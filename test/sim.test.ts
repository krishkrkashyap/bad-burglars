import { describe, expect, it } from 'vitest'
import { botInput, newBot } from '../shared/bot.ts'
import { C } from '../shared/constants.ts'
import { HOUSE, canStand, findPath, groundAt, hidden, lineOfSight, moveBody, mustDuck, type Body, type Vec } from '../shared/house.ts'
import { addPlayer, capture, catReach, createGame, dropPlayer, eat, houseInfo, jobsLeft, kidReach, lootInView, makeMess, moveBurglar, noise, removePlayer, returnPlayer, sackValue, startMatch, startNight, step, viewFor, wakeCat, type Game, type Input, type Loot, type Mode, type Player, type TrapKind } from '../shared/sim.ts'

const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const start = (n: number, seed = 1, mode: Mode = 'computer') => {
  const g = createGame(seeded(seed))
  g.mode = mode
  for (let i = 0; i < n; i++) addPlayer(g, `p${i}`, `P${i}`)
  startMatch(g)
  return g
}
/** A night where nobody hunts: no traps, the kid stands still, the cat sleeps. */
const calm = (n: number) => { const g = start(n); g.traps = []; g.kid.pause = 1e9; return g }
const input = (over: Partial<Input> = {}): Input => ({ seq: 1, mx: 0, mz: 0, yaw: 0, crouch: false, jump: false, use: false, pocket: -1, ...over })
const lookAt = (p: Vec, t: Vec) => Math.atan2(t.x - p.x, t.z - p.z)
const tick = (g: Game, inputs: Record<string, Partial<Input>> = {}, seconds: number = C.tick) => {
  for (let i = 0; i < Math.round(seconds / C.tick); i++) {
    for (const p of g.players) if (p.connected) p.input = input({ yaw: p.yaw, ...inputs[p.id] })
    step(g, C.tick)
  }
}
const tap = (g: Game, id: string, over: Partial<Input> = {}) => { tick(g, { [id]: { ...over, use: false } }); tick(g, { [id]: { ...over, use: true } }); tick(g, { [id]: { ...over, use: false } }) }
const hold = (g: Game, id: string, seconds: number, over: Partial<Input> = {}) => { tick(g, { [id]: { ...over, use: false } }); tick(g, { [id]: { ...over, use: true } }, seconds) }
const place = (p: Player, at: Vec, look?: Vec, y = 0) => { Object.assign(p, { x: at.x, z: at.z, y, vy: 0 }); if (look) p.yaw = lookAt(at, look) }
/** Known items only, everything else gone. */
const only = (g: Game, ...items: Partial<Loot>[]) => { g.loot = items.map((o, id) => ({ id, kind: 'ring', big: false, value: 50, at: 'floor', by: [], x: 9, z: 23, y: 0, ...o })) }
const sackFull = (g: Game, value: number) => { g.loot.push({ id: g.loot.length, kind: 'harp', big: true, value, at: 'sack', by: [], x: 0, z: 0, y: 0 }); g.sack.push(g.loot.length - 1) }
const escape = (g: Game, p: Player) => { g.time = Math.min(g.time, C.windowOpens - 5); place(p, { x: 1.4, z: 26.5 }, HOUSE.window); hold(g, p.id, C.holdEscape + 0.2) }
const trap = (g: Game, kind: TrapKind, at: Vec) => { g.traps.push({ id: g.nextTrap++, kind, ...at, who: null }) }
const mid = (id: string) => { const r = HOUSE.rooms.find((q) => q.id === id)!; return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 } }

describe('house', () => {
  it.each(['kid', 'cat', 'burglar'] as const)('lets the %s reach every room, chore, mess and basket', (who) => {
    const spots = [...HOUSE.rooms.map((r) => ({ ...mid(r.id), extra: r.extra, name: r.id })), ...HOUSE.jobs.map((j) => ({ ...j, name: j.label })), ...HOUSE.pranks.map((p) => ({ x: p.mx, z: p.mz, extra: p.extra, name: p.chore }))]
    for (const s of spots) {
      const path = findPath(HOUSE.kid, s, who, true)
      expect(path.length, s.name).toBeGreaterThan(0)
      if (!HOUSE.rooms.some((r) => r.id === s.name)) expect(Math.hypot(path.at(-1)!.x - s.x, path.at(-1)!.z - s.z), s.name).toBeLessThan(1)
      if (s.extra) expect(findPath(HOUSE.kid, s, who, false).at(-1)?.x ?? 0, s.name).toBeLessThan(44)
    }
  })
  it('stops bodies and sight at walls and closed doors', () => {
    const doors = { open: HOUSE.doors.map(() => false), extra: false }
    let p: Vec = { x: 9.5, z: 16 }
    for (let i = 0; i < 100; i++) p = moveBody(p, 0, -0.2, false, doors)
    expect(p.z).toBeGreaterThan(14)
    expect(lineOfSight({ x: 9.5, z: 16 }, { x: 9.5, z: 12 }, doors)).toBe(false)
    doors.open[0] = true
    expect(lineOfSight({ x: 9.5, z: 16 }, { x: 9.5, z: 12 }, doors)).toBe(true)
  })
  it('lets only crouching burglars under furniture', () => {
    const doors = { open: HOUSE.doors.map(() => true), extra: false }
    const go = (crouch: boolean) => { let p: Vec = { x: 6, z: 3 }; for (let i = 0; i < 30; i++) p = moveBody(p, -0.1, 0, crouch, doors); return p.x }
    expect(go(false)).toBeGreaterThan(4)
    expect(go(true)).toBeLessThan(4)
  })
})

describe('nowhere is safe forever', () => {
  const doors = { open: HOUSE.doors.map(() => true), extra: true }
  /** Every spot a burglar can stand on: the floor and the top of anything. */
  const spots: Body[] = []
  for (let x = 0.4; x < HOUSE.w; x += 0.35) for (let z = 0.4; z < HOUSE.d; z += 0.35) {
    for (const y of new Set([0, groundAt({ x, z }, 99)])) {
      const p = { x, z, y, vy: 0 }
      if (HOUSE.boxes.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y0 < y + C.standing && b.y1 > y + 0.01)) continue
      const q = moveBody(p, 0, 0, false, doors)
      if (y < 5 && Math.hypot(q.x - x, q.z - z) < 0.01 && !mustDuck(p) && groundAt(p, y) === y) spots.push(p)
    }
  }
  const cells = (who: 'kid' | 'cat') => { const out: Vec[] = []; for (let x = 0.5; x < HOUSE.w; x++) for (let z = 0.5; z < HOUSE.d; z++) if (canStand({ x, z }, who, true) && findPath(HOUSE.kid, { x, z }, who, true).length) out.push({ x, z }); return out }
  const missed = (who: 'kid' | 'cat', list: Body[], reach: (p: Body) => number) => {
    const from = cells(who)
    return list.filter((p) => !from.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < reach(p) && lineOfSight(c, p, doors))).map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)} y${p.y.toFixed(1)}`)
  }
  it('the kid can grab a burglar on any open spot', () => {
    expect(spots.length).toBeGreaterThan(5000)
    expect(missed('kid', spots.filter((p) => !hidden(p)), kidReach)).toEqual([])
  })
  it('the cat can catch a burglar on anything low', () => {
    expect(missed('cat', spots.filter((p) => !hidden(p) && p.y < C.cat.jump), (p) => catReach(p))).toEqual([])
  })
})

describe('jumping', () => {
  const doors = { open: HOUSE.doors.map(() => true), extra: true }
  /** Runs towards each point in turn, hopping all the way. */
  const parkour = (from: Vec, route: Vec[]) => {
    let b: Body = { ...from, y: 0, vy: 0 }
    for (const to of route) for (let i = 0; i < 70; i++) {
      const d = Math.hypot(to.x - b.x, to.z - b.z)
      if (d < 0.25 && b.vy === 0) break
      const k = d > 0.3 ? 0.8 : 0
      b = moveBurglar(b, { mx: ((to.x - b.x) / d) * k, mz: ((to.z - b.z) / d) * k, crouch: false, jump: true }, undefined, 1, doors, C.tick)
    }
    for (let i = 0; i < 30; i++) b = moveBurglar(b, { mx: 0, mz: 0, crouch: false, jump: false }, undefined, 1, doors, C.tick)
    return b
  }
  const on = (b: Vec) => groundAt(b, 99)
  it.each([
    ['living room table', { x: 7, z: 9 }, [[8.75, 8.35], [10.35, 8.35], [11.95, 8.35], [11, 5.5]], 4],
    ['kitchen table', { x: 33.8, z: 11.5 }, [[33.85, 9.55], [33.85, 7.95], [33.85, 6.35], [31, 7]], 4],
    ['kitchen counter', { x: 38, z: 2.5 }, [[37.05, 1.15], [35.45, 1.15], [33.85, 1.15], [31, 1.2]], 3.7],
    ['bed', { x: 28, z: 28.5 }, [[29.45, 30.65], [31.05, 30.65], [34, 29]], 3],
    ['study table', { x: 46.5, z: 12 }, [[48.15, 9.95], [48.15, 8.35], [48.15, 6.75], [51, 8]], 4],
  ])('climbs the toy blocks onto the %s', (_name, from, route, height) => {
    const b = parkour(from, route.map(([x, z]) => ({ x, z })))
    expect(b.y).toBeCloseTo(height, 1)
    expect(on(b)).toBeCloseTo(height, 1)
  })
  it('cannot reach a table straight from the floor, and walks off an edge back down', () => {
    expect(parkour({ x: 6, z: 5 }, [{ x: 10, z: 5 }]).y).toBe(0)
    let b: Body = { x: 10, z: 5, y: 4, vy: 0 }
    for (let i = 0; i < 60; i++) b = moveBurglar(b, { mx: -1, mz: 0, crouch: false, jump: false }, undefined, 1, doors, C.tick)
    expect(b.y).toBe(0)
    expect(b.x).toBeLessThan(8)
  })
})

describe('loot', () => {
  it.each([2, 3, 5, 10])('spawns enough for %i players', (n) => {
    const g = start(n)
    const sum = (l: Loot[]) => l.reduce((s, o) => s + o.value, 0)
    expect(g.quota).toBe(80 * n)
    expect(sum(g.loot.filter((l) => !l.big))).toBeGreaterThanOrEqual(1.5 * g.quota)
    expect(sum(g.loot)).toBeGreaterThanOrEqual(2.5 * g.quota)
    expect(g.loot.every((l) => !l.big || l.y === 0)).toBe(true)
  })
  it('goes from floor to hand to pocket and back, hidden from others while pocketed', () => {
    const g = calm(2)
    only(g, { x: 9, z: 23 })
    const [a, b] = g.players
    place(a, { x: 9, z: 24 }, { x: 9, z: 23 })
    tap(g, 'p0')
    expect(a.held).toBe(0)
    expect(lootInView(g)[0].by).toEqual(['p0'])
    tick(g, { p0: { pocket: 1 } })
    expect(a.pockets).toEqual([null, 0, null])
    expect(lootInView(g)).toEqual([])
    expect(JSON.stringify(viewFor(g, b))).not.toContain('"value":50')
    expect(viewFor(g, a).me.pockets[1]).toEqual({ kind: 'ring', value: 50 })
    tick(g, { p0: { pocket: 3 } })
    tick(g, { p0: { pocket: 1 } })
    expect(a.held).toBe(0)
  })
  it('on a table is out of reach from the floor', () => {
    const g = calm(2)
    only(g, { x: 8.4, z: 5, y: 4 })
    place(g.players[0], { x: 7.5, z: 5 }, { x: 8.4, z: 5 })
    tap(g, 'p0')
    expect(g.players[0].held).toBe(null)
    place(g.players[0], { x: 9.4, z: 5 }, { x: 8.4, z: 5 }, 4)
    tap(g, 'p0')
    expect(g.players[0].held).toBe(0)
  })
  it('needs two burglars for big loot, and drops it loudly when one lets go', () => {
    const g = calm(2)
    only(g, { big: true, kind: 'harp', value: 200, x: 9, z: 23 })
    const [a, b] = g.players
    place(a, { x: 8, z: 23 }, { x: 9, z: 23 })
    place(b, { x: 10, z: 23 }, { x: 9, z: 23 })
    tap(g, 'p0')
    tick(g, { p0: { mz: 1, jump: true } }, 1)
    expect([a.z, a.y]).toEqual([23, 0])
    tap(g, 'p1')
    expect(g.loot[0].by).toEqual(['p0', 'p1'])
    tick(g, { p0: { mz: 1 }, p1: { mz: 1 } }, 1)
    expect(a.z).toBeGreaterThan(24)
    const before = g.meter
    tap(g, 'p1')
    expect([a.held, b.held]).toEqual([null, null])
    expect(g.meter).toBeGreaterThan(before + 20)
  })
  it('does not reach through walls', () => {
    const g = calm(2)
    only(g, { x: 4, z: 14.9 })
    place(g.players[0], { x: 4, z: 13.4 }, { x: 4, z: 15 })
    place(g.players[1], { x: 4.2, z: 14.9 })
    tap(g, 'p0')
    expect(g.players[0].target).toBe(null)
  })
})

describe('sack and shove', () => {
  it('takes loot, and gives back only the latest small item after a 2 second hold', () => {
    const g = calm(2)
    only(g, { x: 5, z: 29 })
    const a = g.players[0]
    place(a, { x: 5, z: 29.6 }, HOUSE.sack)
    a.held = 0
    Object.assign(g.loot[0], { at: 'held', by: ['p0'] })
    tap(g, 'p0')
    expect(sackValue(g)).toBe(50)
    sackFull(g, 200)
    tick(g, { p0: { use: true } }, 1.5)
    expect(a.held).toBe(null)
    tick(g, { p0: { use: true } }, 0.7)
    expect(a.held).toBe(0)
    expect(sackValue(g)).toBe(200)
  })
  it('shows its total only to players who can see it', () => {
    const g = calm(2)
    const [a, b] = g.players
    place(a, { x: 8, z: 28.5 }, HOUSE.sack)
    place(b, { x: 15, z: 8 })
    sackFull(g, 200)
    tick(g)
    expect([viewFor(g, a).me.sack, viewFor(g, b).me.sack]).toEqual([200, 0])
  })
  it('shoving drops the held item and one pocket item, then cools down', () => {
    const g = calm(2)
    only(g, {}, {}, {})
    const [a, b] = g.players
    place(a, { x: 8, z: 25 }, { x: 9, z: 25 })
    place(b, { x: 9, z: 25 })
    b.held = 0; Object.assign(g.loot[0], { at: 'held', by: ['p1'] })
    b.pockets = [1, 2, null]; g.loot[1].at = g.loot[2].at = 'pocket'
    tap(g, 'p0')
    expect(b.held).toBe(null)
    expect(b.pockets.filter((x) => x !== null)).toHaveLength(1)
    expect(b.x).toBeGreaterThan(9.3)
    expect(a.shoveCd).toBeGreaterThan(2)
  })
})

describe('mischief', () => {
  it('adds a chore, happens once, and a loud one wakes the cat after its culprit', () => {
    const g = calm(2)
    only(g)
    const vase = HOUSE.pranks.findIndex((p) => p.kind === 'vase')
    const jobs = jobsLeft(g)
    place(g.players[0], { x: 25.4, z: 17.8 }, HOUSE.pranks[vase])
    hold(g, 'p0', C.holdPrank + 0.2)
    expect(g.pranked[vase]).toBe(true)
    expect(jobsLeft(g)).toBe(jobs + 1)
    expect(g.cat.st).toBe('waking')
    expect(g.cat.prey).toBe('p0')
    expect(g.players[0].target?.act).not.toBe('prank')
  })
  it('a quiet mess annoys the cat without waking it', () => {
    const g = calm(2)
    makeMess(g, g.players[0], HOUSE.pranks.findIndex((p) => p.kind === 'flour'))
    expect(g.cat.st).toBe('asleep')
    expect(g.meter).toBe(C.noise.prank.cat)
  })
  it('the table pranks need a climb', () => {
    const g = calm(2)
    only(g)
    const tea = HOUSE.pranks.findIndex((p) => p.kind === 'tea' && p.x < 20)
    const at = HOUSE.pranks[tea]
    place(g.players[0], { x: 7.4, z: 4.4 }, at)
    tick(g)
    expect(g.players[0].target?.act).not.toBe('prank')
    place(g.players[0], { x: 9.8, z: 4.6 }, at, 4)
    tick(g)
    expect(g.players[0].target).toMatchObject({ act: 'prank', id: tea })
  })
})

describe('the kid', () => {
  it('does his chores, messes first, then roams free', () => {
    const g = start(2)
    g.traps = []
    only(g)
    g.players.forEach((p) => { p.hole = 3 })
    g.kid.trapT = 1e9
    makeMess(g, g.players[0], HOUSE.pranks.findIndex((p) => p.kind === 'toys'))
    g.kid.mode = 'jobs'
    tick(g, {}, C.kid.mess + 12)
    expect(g.chores.find((c) => c.prank >= 0)!.done).toBeGreaterThanOrEqual(C.kid.mess)
    tick(g, {}, 170)
    expect(jobsLeft(g)).toBe(0)
    expect(['free', 'looking']).toContain(g.kid.act)
  })
  it('catches a burglar in the open, who drops everything and lands in the cage', () => {
    const g = start(3)
    g.traps = []
    only(g, {}, {})
    const a = g.players[0]
    place(a, { x: 26.5, z: 28 })
    a.pockets = [0, 1, null]
    g.loot[0].at = g.loot[1].at = 'pocket'
    g.kid.pause = 0
    for (let i = 0; i < 200 && a.status === 'free'; i++) tick(g)
    expect(a.status).toBe('caged')
    expect(a.pockets).toEqual([null, null, null])
    expect(g.loot.every((l) => l.at === 'floor')).toBe(true)
  })
  it('misses burglars in holes and crouching under furniture', () => {
    const g = start(2)
    g.traps = []
    const [a, b] = g.players
    place(a, { x: 35, z: 27 }); a.crouch = true
    a.input = null
    b.hole = 4; b.x = 25; b.z = 20.3
    Object.assign(g.kid, { pause: 0, x: 30.5, z: 26.5, yaw: Math.PI / 2 })
    tick(g, { p0: { crouch: true } }, 6)
    expect([a.status, b.status]).toEqual(['free', 'free'])
    expect(g.kid.chase).toBe(null)
  })
  it('comes to look when he hears something', () => {
    const g = start(2)
    g.traps = []
    g.kid.pause = 0
    g.players.forEach((p) => (p.hole = 3))
    noise(g, 'dropBig', { x: 14, z: 17 })
    expect(g.kid.mode).toBe('look')
    tick(g, {}, 7)
    expect(Math.hypot(g.kid.x - 14, g.kid.z - 17)).toBeLessThan(2.5)
  })
  it('lets the longest caged go after a noisy 5 second hold', () => {
    const g = calm(3)
    only(g)
    const [a, b, c] = g.players
    capture(g, b); g.clock++
    capture(g, a)
    g.kid.pause = 1e9
    place(c, { x: 40, z: 5.8 }, { x: 40, z: 4 })
    hold(g, 'p2', 4.5)
    expect(b.status).toBe('caged')
    tick(g, { p2: { use: true } }, 0.7)
    expect([b.status, a.status]).toEqual(['free', 'caged'])
    expect(g.meter).toBeGreaterThan(10)
  })
})

describe('the cage', () => {
  it('gives way by itself after a minute', () => {
    const g = calm(2)
    capture(g, g.players[0])
    g.kid.pause = 1e9
    tick(g, {}, C.cageTime - 1)
    expect(g.players[0].status).toBe('caged')
    tick(g, {}, 2)
    expect(g.players[0].status).toBe('free')
  })
})

describe('traps', () => {
  const at = { x: 9, z: 17 }
  const walkOver = (kind: TrapKind, over: Partial<Input> = {}) => {
    const g = calm(2)
    only(g, {})
    trap(g, kind, at)
    const a = g.players[0]
    place(a, { x: 7.6, z: 17 })
    tick(g, { p0: { mx: 1, ...over } }, 0.7)
    return { g, a }
  }
  it('a mousetrap holds for 4 seconds, then is used up', () => {
    const { g, a } = walkOver('snap')
    expect(a.stuckBy).not.toBe(null)
    const x = a.x
    tick(g, { p0: { mx: 1, jump: true } }, 2)
    expect(a.x).toBe(x)
    tick(g, { p0: { mx: 1 } }, 3)
    expect(a.x).toBeGreaterThan(x + 1)
    expect(g.traps).toEqual([])
  })
  it('can be jumped over', () => {
    const { a } = walkOver('snap', { jump: true })
    expect(a.stuckBy).toBe(null)
    expect(a.x).toBeGreaterThan(9.8)
  })
  it('honey slows, a bell calls the kid and is gone', () => {
    const { a } = walkOver('honey')
    expect(a.slow).toBe(C.trap.honeySlow)
    const { g } = walkOver('bell')
    expect(g.traps).toEqual([])
  })
  it('a friend can lift the box, and the cat cannot eat who is inside', () => {
    const { g, a } = walkOver('box')
    expect(viewFor(g, a).me.stuck).toBeGreaterThan(8)
    Object.assign(g.cat, { st: 'hunting', t: 30, x: a.x + 1, z: a.z, prey: 'p0', smell: 30 })
    const b = g.players[1]
    b.hole = 1
    tick(g, {}, 1)
    expect(a.status).toBe('free')
    Object.assign(g.cat, { st: 'asleep' })
    b.hole = null
    place(b, { x: a.x - 1.5, z: a.z }, a)
    hold(g, 'p1', C.holdLift + 0.2)
    expect(a.stuckBy).toBe(null)
  })
  it('can be disarmed', () => {
    const g = calm(2)
    only(g)
    trap(g, 'snap', at)
    place(g.players[0], { x: 7.6, z: 17 }, at)
    hold(g, 'p0', C.holdDisarm + 0.2)
    expect(g.traps).toEqual([])
  })
  it('the computer kid sets them, but never too many', () => {
    const g = start(2)
    g.players.forEach((p) => (p.hole = 3))
    const seen = new Set<number>()
    for (let i = 0; i < 2000; i++) { tick(g); g.traps.forEach((t) => seen.add(t.id)); expect(g.traps.length).toBeLessThanOrEqual(C.trap.most[0]) }
    expect(seen.size).toBeGreaterThan(4)
  })
})

describe('mouse holes', () => {
  it('hide you and lead to other rooms', () => {
    const g = calm(2)
    only(g)
    const a = g.players[0]
    place(a, { x: 13, z: 15.4 }, HOUSE.holes[1])
    tap(g, 'p0')
    expect(a.hole).toBe(1)
    expect(viewFor(g, g.players[1]).players.find((p) => p.id === 'p0')!.hole).toBe(true)
    tick(g, { p0: { mx: 1 } }, 1)
    expect(a.x).toBe(13)
    tick(g, { p0: { jump: true } })
    expect(a.hole).toBe(2)
    tap(g, 'p0')
    expect(a.hole).toBe(null)
    expect(a.z).toBeLessThan(13.7)
    expect(Math.abs(a.x - 36)).toBeLessThan(1)
  })
})

describe('the cat', () => {
  it('hunts the culprit, swallows them for 120 seconds, and sleeps', () => {
    const g = calm(2)
    only(g, { at: 'pocket' })
    const [a, b] = g.players
    a.pockets[0] = 0
    b.hole = 3
    place(a, { x: 14, z: 5 })
    wakeCat(g, 'p0')
    for (let i = 0; i < 300 && a.status === 'free'; i++) tick(g)
    expect(a.status).toBe('eaten')
    expect(g.loot[0].at).toBe('floor')
    tick(g, {}, 60)
    expect(g.cat.st).toBe('asleep')
    expect(g.phase).toBe('night')
    tick(g, {}, 59)
    expect(a.status).toBe('eaten')
    tick(g, {}, 2)
    expect(a.status).toBe('free')
    expect(Math.hypot(a.x - 9, a.z - 26)).toBeLessThan(6)
  })
  it('cannot reach table tops, holes or deep under furniture, but gets you at the edge', () => {
    const hunt = (put: (p: Player) => void, over: Partial<Input> = {}) => {
      const g = calm(2)
      const [a, b] = g.players
      b.hole = 3
      put(a)
      Object.assign(g.cat, { st: 'hunting', t: 20, prey: 'p0', smell: 20, x: 6, z: 5 })
      tick(g, { p0: over }, 8)
      return a.status
    }
    expect(hunt((p) => place(p, { x: 10.5, z: 5.5 }, undefined, 4))).toBe('free')
    expect(hunt((p) => { p.hole = 0 })).toBe('free')
    expect(hunt((p) => { place(p, { x: 2.5, z: 5.5 }); p.crouch = true }, { crouch: true })).toBe('free')
    expect(hunt((p) => { place(p, { x: 3.6, z: 5.5 }); p.crouch = true }, { crouch: true })).toBe('eaten')
    expect(hunt((p) => place(p, { x: 6, z: 11 }))).toBe('eaten')
  })
  it('wakes from too much noise, and counts less per person in a bigger crew', () => {
    const [two, ten] = [calm(2), calm(10)]
    noise(two, 'shove', two.players[0].status === 'free' ? { x: 9, z: 26 } : HOUSE.kid)
    noise(ten, 'shove', { x: 9, z: 26 })
    expect(two.meter).toBe(10)
    expect(ten.meter).toBeCloseTo(4)
    noise(two, 'shove', { x: 9, z: 26 }, 20)
    tick(two)
    expect(two.cat.st).toBe('waking')
  })
  it('meter fills from running, not walking, and drains in silence', () => {
    const g = calm(2)
    only(g)
    place(g.players[0], { x: 3, z: 17 })
    tick(g, { p0: { mx: 0.6 } }, 2)
    expect(g.meter).toBe(0)
    tick(g, { p0: { mx: 1 } }, 3)
    expect(g.meter).toBeCloseTo(3 * C.noise.run.cat, 0)
    const loud = g.meter
    tick(g, {}, 3)
    expect(g.meter).toBeCloseTo(loud - 2 * C.drain, 0)
  })
})

describe('end of a night', () => {
  it('pays escaped burglars an even share, their pockets, and a bonus per mess', () => {
    const g = calm(3)
    only(g, { value: 40, at: 'pocket' })
    sackFull(g, 301)
    const [a, b, c] = g.players
    a.pockets[0] = 0
    makeMess(g, a, HOUSE.pranks.findIndex((p) => p.kind === 'flour'))
    capture(g, c)
    g.kid.pause = 1e9
    escape(g, a)
    expect(g.phase).toBe('night')
    escape(g, b)
    expect(g.phase).toBe('reveal')
    expect(g.reveal).toMatchObject({ success: true, messes: 1, bonus: 10 })
    expect([a.money, b.money, c.money]).toEqual([200, 160, 0])
    startNight(g)
    expect(g.quota).toBe(3 * C.quotaPerPlayer[1])
    expect(c.status).toBe('free')
  })
  it('fails when the sack is short, and nobody is paid', () => {
    const g = calm(2)
    only(g, { value: 60, at: 'pocket' })
    g.players[0].pockets[0] = 0
    sackFull(g, 159)
    g.players.forEach((p) => escape(g, p))
    expect(g.phase).toBe('end')
    expect(g.reveal!.success).toBe(false)
    expect(g.players.map((p) => p.money)).toEqual([0, 0])
  })
  it('fails when everyone is caged, but waits for someone in the cat', () => {
    const g = calm(2)
    sackFull(g, 999)
    capture(g, g.players[0])
    g.kid.pause = 1e9
    eat(g, g.players[1])
    tick(g, {}, 1)
    expect(g.phase).toBe('night')
    capture(g, g.players[1])
    tick(g)
    expect(g.reveal!.success).toBe(false)
  })
  it('ends when Mom comes home, with nothing for those still inside', () => {
    const g = calm(2)
    sackFull(g, 200)
    escape(g, g.players[0])
    g.time = 0.01
    tick(g)
    expect(g.players.map((p) => p.money)).toEqual([200, 0])
  })
  it('ends the match after the third night', () => {
    const g = calm(2)
    for (let n = 0; n < 3; n++) { if (n) startNight(g); g.traps = []; g.kid.pause = 1e9; sackFull(g, 5000); g.players.forEach((p) => escape(g, p)) }
    expect(g.phase).toBe('end')
    expect(g.reveal!.success).toBe(true)
  })
})

describe('review findings', () => {
  it('loot dropped at a wall stays in the room', () => {
    for (let seed = 1; seed < 60; seed++) {
      const g = start(2, seed)
      only(g, {}, {}, {})
      const a = g.players[0]
      place(a, seed % 2 ? { x: 0.56, z: 27 } : { x: 43.4, z: 15.5 })
      a.pockets = [0, 1, 2]
      g.loot.forEach((l) => (l.at = 'pocket'))
      capture(g, a)
      for (const l of g.loot) expect(l.x > 0.2 && l.x < 43.8, `${l.x}`).toBe(true)
    }
  })
  it('a big item is never left inside a wall', () => {
    const g = calm(2)
    only(g, { big: true, kind: 'harp', at: 'held', by: ['p0', 'p1'], x: 10, z: 12 })
    const [a, b] = g.players
    a.held = b.held = 0
    place(a, { x: 6, z: 12.8 }); place(b, { x: 6, z: 15.4 })
    tick(g)
    expect(g.loot[0]).toMatchObject({ x: 10, z: 12 })
  })
  it('a second crash turns a sleepy cat around', () => {
    const g = calm(2)
    g.cat.st = 'returning'
    makeMess(g, g.players[0], 0)
    expect(g.cat).toMatchObject({ st: 'waking', prey: 'p0' })
  })
  it('someone removed from a trap takes the trap with them', () => {
    const g = calm(3)
    trap(g, 'box', { x: 9, z: 17 })
    place(g.players[0], { x: 9, z: 17 })
    tick(g)
    expect(g.traps[0].who).toBe('p0')
    removePlayer(g, 'p0')
    expect(g.traps).toEqual([])
  })
  it('one burglar under a table cannot stop the chores', () => {
    const g = start(2)
    g.traps = []; g.kid.trapT = 1e9; g.kid.pause = 0
    only(g)
    const a = g.players[0]
    g.players[1].hole = 3
    let lost = 0
    for (let i = 0; i < 160 / C.tick; i++) { if (a.status === 'free') place(a, { x: 10.5, z: 5.5 }); else lost++; g.cat.st = 'asleep'; g.meter = 0; tick(g) }
    expect(lost > 0 || g.chores.filter((c) => c.done >= c.need).length > 1).toBe(true)
  })
  it('the window opens when the quota is met or time runs short', () => {
    const g = calm(2)
    const a = g.players[0]
    place(a, { x: 1.4, z: 26.5 }, HOUSE.window)
    hold(g, 'p0', 3)
    expect([a.status, a.target?.act]).toEqual(['free', 'locked'])
    sackFull(g, g.quota)
    hold(g, 'p0', 2.2)
    expect(a.status).toBe('escaped')
  })
})

describe('friends as the kid', () => {
  it.each([[2, 4], [3, 3], [5, 5], [10, 10]])('gives each of %i players the same number of turns over %i nights', (n, nights) => {
    const g = start(n, 1, 'turns')
    while (g.phase === 'night') { g.time = 0; tick(g); if ((g.phase as string) === 'reveal') startNight(g) }
    expect(g.night).toBe(nights)
    expect(new Set(g.players.map((p) => p.kidTurns)).size).toBe(1)
  })
  it('takes turns, counts only burglars for the quota, and plays on after a failed night', () => {
    const g = start(3, 1, 'turns')
    const kids: string[] = []
    for (let n = 0; n < 3; n++) {
      kids.push(g.kid.player!)
      expect(g.players.filter((p) => p.status === 'kid').map((p) => p.id)).toEqual([g.kid.player])
      expect(g.quota).toBe(C.quotaPerPlayer[n] * 2)
      g.time = 0
      tick(g)
      expect(g.phase).toBe(n < 2 ? 'reveal' : 'end')
      if (n < 2) startNight(g)
    }
    expect(new Set(kids).size).toBe(3)
    expect(g.players.every((p) => p.money > 0)).toBe(true)
  })
  it('walks, works, traps and catches', () => {
    const g = start(2, 1, 'turns')
    const kid = g.players.find((p) => p.status === 'kid')!, a = g.players.find((p) => p.status === 'free')!
    g.traps = []
    g.kid.pause = 0
    place(a, { x: 10, z: 24 })
    const x = g.kid.x
    tick(g, { [kid.id]: { mx: 1, yaw: Math.PI / 2 } }, 0.5)
    expect(g.kid.x).toBeGreaterThan(x + 1.5)
    tick(g, { [kid.id]: { yaw: 0, pocket: 0 } })
    expect(g.traps).toHaveLength(1)
    tick(g, { [kid.id]: { yaw: 0, pocket: 1 } })
    expect(g.traps).toHaveLength(1)
    const j = g.chores[0]
    Object.assign(g.kid, { x: j.x - 1, z: j.z })
    tick(g, { [kid.id]: { yaw: Math.PI / 2, use: true } }, C.kid.work + 0.2)
    expect(j.done).toBeGreaterThanOrEqual(j.need)
    Object.assign(g.kid, { x: 9, z: 24 })
    tick(g, { [kid.id]: { yaw: Math.PI / 2, use: false } })
    expect(viewFor(g, kid).me.target).toMatchObject({ act: 'catch', id: a.id })
    tick(g, { [kid.id]: { yaw: Math.PI / 2, use: true } }, 0.6)
    expect(a.status).toBe('caged')
  })
  it('is not told who is in a mouse hole, but can poke them out', () => {
    const g = start(2, 1, 'turns')
    const kid = g.players.find((p) => p.status === 'kid')!, a = g.players.find((p) => p.status === 'free')!
    a.hole = 4
    Object.assign(g.kid, { x: 25, z: 21.5, pause: 0 })
    g.chores = []
    tick(g)
    expect(viewFor(g, kid).players.map((p) => p.id)).toEqual([kid.id])
    tick(g, { [kid.id]: { yaw: Math.PI, use: false } })
    tick(g, { [kid.id]: { yaw: Math.PI, use: true } }, C.kid.poke + 0.2)
    expect(a.hole).toBe(null)
  })
  it('the computer takes over when the kid player drops', () => {
    const g = start(3, 1, 'turns')
    const id = g.kid.player!
    dropPlayer(g, id)
    const at = { x: g.kid.x, z: g.kid.z }
    tick(g, {}, 8)
    expect(Math.hypot(g.kid.x - at.x, g.kid.z - at.z)).toBeGreaterThan(1)
    removePlayer(g, id)
    expect(g.kid.player).toBe(null)
    tick(g, {}, 1)
  })
})

describe('leaving', () => {
  it('freezes a dropped burglar, who can come back to the same spot', () => {
    const g = calm(3)
    const a = g.players[0]
    const at = { x: a.x, z: a.z }
    dropPlayer(g, 'p0')
    tick(g, {}, 1)
    expect({ x: a.x, z: a.z }).toEqual(at)
    returnPlayer(g, 'p0')
    expect(a.status).toBe('free')
  })
  it('drops the loot of a removed burglar and keeps their money for the next night', () => {
    const g = calm(3)
    only(g, { at: 'pocket' })
    const a = g.players[0]
    a.pockets[0] = 0
    a.money = 70
    removePlayer(g, 'p0')
    expect(g.loot[0].at).toBe('floor')
    returnPlayer(g, 'p0')
    expect(a.status).toBe('spectator')
    startNight(g)
    expect(a.status).toBe('free')
    expect(a.money).toBe(70)
  })
  it('does not pay a leaver again, nor crash on their old pockets', () => {
    const g = calm(3)
    sackFull(g, 300)
    const [a, b, c] = g.players
    a.pockets = [g.loot.length - 2, 0, 1]
    escape(g, a)
    removePlayer(g, a.id)
    escape(g, b); escape(g, c)
    const paid = a.money
    expect(paid).toBeGreaterThan(100)
    startNight(g)
    g.traps = []; g.kid.pause = 1e9; g.loot = []; g.sack = []
    sackFull(g, 400)
    escape(g, b); escape(g, c)
    expect(a.money).toBe(paid)
    expect(b.money).toBe(100 + 200)
    returnPlayer(g, a.id)
    expect(() => viewFor(g, a)).not.toThrow()
  })
  it('lists a rich player who missed the last night in the final standings', () => {
    const g = calm(3)
    const a = g.players[0]
    a.money = 900
    g.night = 3
    sackFull(g, 5000)
    removePlayer(g, a.id)
    returnPlayer(g, a.id)
    escape(g, g.players[1]); escape(g, g.players[2])
    expect(g.phase).toBe('end')
    expect(g.reveal!.rows.find((r) => r.id === a.id)).toMatchObject({ status: 'away', earned: 0, money: 900 })
  })
})

describe('whole night with bots', () => {
  it.each([[2, 1, 'computer'], [5, 3, 'computer'], [10, 4, 'computer'], [3, 5, 'turns'], [10, 6, 'turns']] as const)('%i players can finish (seed %i, %s)', (n, seed, mode) => {
    const g = start(n, seed, mode)
    const minds = g.players.map(newBot)
    for (let i = 0; i < C.nightLength / C.tick + 5 && g.phase === 'night'; i++) {
      const loot = lootInView(g), house = houseInfo(g)
      g.players.forEach((p, k) => (p.input = botInput(viewFor(g, p), { you: p.id, quota: g.quota, extra: g.doors.extra }, loot, house, minds[k])))
      step(g, C.tick)
      g.fx = []
      // Every item is in exactly one place, and nobody leaves the house.
      for (const l of g.loot) if (l.at === 'held') for (const id of l.by) expect(g.players.find((p) => p.id === id)!.held).toBe(l.id)
      for (const p of [...g.players, g.kid, g.cat]) expect(Number.isFinite(p.x) && p.x > 0 && p.x < 60 && p.z > 0 && p.z < 32).toBe(true)
      for (const p of g.players) expect(p.y >= 0 && p.y < 10).toBe(true)
    }
    expect(['reveal', 'end']).toContain(g.phase)
  })
})
