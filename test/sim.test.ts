import { describe, expect, it } from 'vitest'
import { botInput, newBot } from '../shared/bot.ts'
import { C } from '../shared/constants.ts'
import { LAYOUTS, dist, houseOf, mapFor, type Body, type MapId, type Vec } from '../shared/house.ts'
import { WHEEL, addPlayer, capture, catReach, createGame, dropPlayer, eat, houseInfo, jobsLeft, kidReach, lootInView, makeMess, moveBurglar, noise, removePlayer, returnPlayer, sackValue, startMatch, startNight, step, viewFor, wakeCat, type Game, type Input, type Loot, type MissionKind, type Mode, type Player, type TrapKind } from '../shared/sim.ts'

const HOUSE = houseOf('cottage')
const MAPS = Object.keys(LAYOUTS) as MapId[]
const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
/** Rules are tested in the cottage unless a test says otherwise. */
const start = (n: number, seed = 1, mode: Mode = 'computer', map: MapId = 'cottage') => {
  const g = createGame(seeded(seed))
  g.mode = mode
  g.mapPick = map
  for (let i = 0; i < n; i++) addPlayer(g, `p${i}`, `P${i}`)
  startMatch(g)
  return g
}
/** A night where nobody hunts: no traps, the kid stands still, the cat sleeps. */
const calm = (n: number) => { const g = start(n); g.traps = []; g.cups = []; g.kid.pause = 1e9; g.players.forEach((p) => (p.mission = null)); return g }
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
const only = (g: Game, ...items: Partial<Loot>[]) => { g.loot = items.map((o, id) => ({ id, kind: 'ring', big: false, value: 50, at: 'floor', by: [], x: 9, z: 28, y: 0, ...o })) }
const sackFull = (g: Game, value: number) => { g.loot.push({ id: g.loot.length, kind: 'harp', big: true, value, at: 'sack', by: [], x: 0, z: 0, y: 0 }); g.sack.push(g.loot.length - 1) }
const escape = (g: Game, p: Player) => { g.time = Math.min(g.time, C.windowOpens - 5); place(p, { x: HOUSE.window.x, z: HOUSE.window.z - 1.2 }, HOUSE.window); hold(g, p.id, C.holdEscape + 0.2) }
const trap = (g: Game, kind: TrapKind, at: Vec) => { g.traps.push({ id: g.nextTrap++, kind, ...at, who: null }) }
/** Open spots in the cottage. North row: kitchen, living room. South row: exit, bedroom. */
const LIVING = { x: 33, z: 10.5 }, EXIT = { x: 11, z: 30 }

describe.each(MAPS)('the %s', (id) => {
  const h = houseOf(id)
  const open = h.doors.map(() => true)
  it('has every place the rules need, and enough chores', () => {
    for (const k of ['sack', 'window', 'spawn', 'cage', 'cageOut', 'kid', 'basket'] as const) expect(h[k], k).toBeTruthy()
    expect(h.jobs.length).toBeGreaterThanOrEqual(LAYOUTS[id].chores[2])
    expect(h.pranks.length).toBeGreaterThanOrEqual(9)
    expect(h.doors.map((d) => d.id)).toEqual(h.doors.map((_, i) => i))
  })
  it.each(['kid', 'cat', 'burglar'] as const)('lets the %s reach every room, chore, mess and basket', (who) => {
    const exact = [...h.jobs.map((j) => ({ ...j, name: j.label })), ...h.pranks.map((p) => ({ x: p.mx, z: p.mz, name: p.chore })), { ...h.basket, name: 'basket' }, { ...h.cageOut, name: 'cage' }, { ...h.kid, name: 'kid' }, { ...h.spawn, name: 'spawn' }]
    for (const q of [...exact, ...h.rooms.map((r) => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, name: '' }))]) {
      const path = h.findPath(h.spawn, q, who)
      if (dist(h.spawn, q) > 2) expect(path.length, q.name).toBeGreaterThan(0)
      if (q.name && path.length) expect(dist(path.at(-1)!, q), q.name).toBeLessThan(1.1)
    }
  })
  it('has climbable toy blocks up to everything worth reaching', () => {
    const touches = (a: Vec & any, b: any) => Math.max(b.x0 - a.x1, a.x0 - b.x1, b.z0 - a.z1, a.z0 - b.z1) < 1.2
    for (const top of new Set(h.pranks.filter((p) => p.y > 1).map((p) => h.boxes.find((b) => b.y1 === p.y && p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1)))) {
      const reached = h.boxes.filter((b) => b.y0 === 0 && b.y1 <= 1.15)
      for (const b of reached) for (const next of h.boxes) if (!reached.includes(next) && next.y1 - b.y1 <= 1.15 && touches(b, next)) reached.push(next)
      expect(reached, `${top?.kind} at ${top?.x0}`).toContain(top)
    }
  })

  /** Every spot a burglar can stand on: the floor and the top of anything. */
  const spots: Body[] = []
  for (let x = 0.4; x < h.w; x += 0.35) for (let z = 0.4; z < h.d; z += 0.35) for (const y of new Set([0, h.groundAt({ x, z }, 99)])) {
    const p = { x, z, y, vy: 0 }
    if (y > 5 || h.boxes.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y0 < y + C.standing && b.y1 > y + 0.01)) continue
    if (dist(h.moveBody(p, 0, 0, false, open), p) < 0.01 && !h.mustDuck(p) && h.groundAt(p, y) === y && !h.hidden(p)) spots.push(p)
  }
  const missed = (who: 'kid' | 'cat', list: Body[], reach: (p: Body) => number) => {
    const from: Vec[] = []
    for (let x = 0.5; x < h.w; x++) for (let z = 0.5; z < h.d; z++) if (h.canStand({ x, z }, who)) from.push({ x, z })
    return list.filter((p) => { const r = reach(p); return !from.some((c) => Math.abs(c.x - p.x) < r && dist(c, p) < r && h.lineOfSight(c, p, open)) }).map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)} y${p.y.toFixed(1)}`)
  }
  it('has no spot where the kid cannot grab a burglar', () => {
    expect(spots.length).toBeGreaterThan(8000)
    expect(missed('kid', spots, (p) => kidReach(h, p))).toEqual([])
  })
  it('has no low spot where the cat cannot catch one', () => {
    expect(missed('cat', spots.filter((p) => p.y < C.cat.jump), (p) => catReach(p))).toEqual([])
  })
})

describe('moving about', () => {
  const open = HOUSE.doors.map(() => true)
  const go = (from: Body, i: Partial<Input>, ticks: number) => { let b: Body = from; for (let n = 0; n < ticks; n++) b = moveBurglar(b, input(i), undefined, 1, HOUSE, open, C.tick); return b }
  it('stops bodies and sight at walls and closed doors', () => {
    const shut = HOUSE.doors.map(() => false)
    let p: Vec = { x: 10.5, z: 19 }
    for (let i = 0; i < 100; i++) p = HOUSE.moveBody(p, 0, -0.2, false, shut)
    expect(p.z).toBeGreaterThan(16)
    expect(HOUSE.lineOfSight({ x: 10.5, z: 19 }, { x: 10.5, z: 13 }, shut)).toBe(false)
    expect(HOUSE.lineOfSight({ x: 10.5, z: 19 }, { x: 10.5, z: 13 }, open)).toBe(true)
  })
  it('lets only crouching burglars under furniture', () => {
    const from = { x: 26, z: 5, y: 0, vy: 0 } // in front of the sofa
    expect(go(from, { mz: -1 }, 60).z).toBeGreaterThan(3.5)
    expect(go(from, { mz: -1, crouch: true }, 60).z).toBeLessThan(3)
  })
  it('climbs the kitchen blocks onto the table, and walks off the edge back down', () => {
    let b: Body = { x: 16.85, z: 11.6, y: 0, vy: 0 }
    for (const to of [{ x: 16.85, z: 9.75 }, { x: 16.85, z: 8.15 }, { x: 16.85, z: 6.55 }, { x: 14, z: 7 }]) for (let i = 0; i < 70; i++) {
      const d = dist(b, to)
      if (d < 0.25 && b.vy === 0) break
      const k = d > 0.3 ? 0.8 : 0
      b = go(b, { mx: ((to.x - b.x) / d) * k, mz: ((to.z - b.z) / d) * k, jump: true }, 1)
    }
    b = go(b, {}, 30)
    expect(b.y).toBeCloseTo(4, 1)
    expect(go(b, { mx: -1 }, 60).y).toBe(0)
  })
  it('cannot jump straight onto a table', () => {
    expect(go({ x: 8, z: 7.5, y: 0, vy: 0 }, { mx: 0.8, jump: true }, 60).y).toBeLessThan(1.5)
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
    only(g, { x: 9, z: 28 })
    const [a, b] = g.players
    place(a, { x: 9, z: 29 }, { x: 9, z: 28 })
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
    only(g, { x: 10.4, z: 7.5, y: 4 })
    place(g.players[0], { x: 9.4, z: 7.5 }, { x: 10.4, z: 7.5 })
    tap(g, 'p0')
    expect(g.players[0].held).toBe(null)
    place(g.players[0], { x: 11.4, z: 7.5 }, { x: 10.4, z: 7.5 }, 4)
    tap(g, 'p0')
    expect(g.players[0].held).toBe(0)
  })
  it('needs two burglars for big loot, and drops it loudly when one lets go', () => {
    const g = calm(2)
    only(g, { big: true, kind: 'harp', value: 200, x: 9, z: 28 })
    const [a, b] = g.players
    place(a, { x: 8, z: 28 }, { x: 9, z: 28 })
    place(b, { x: 10, z: 28 }, { x: 9, z: 28 })
    tap(g, 'p0')
    tick(g, { p0: { mz: 1, jump: true } }, 1)
    expect([a.z, a.y]).toEqual([28, 0])
    tap(g, 'p1')
    expect(g.loot[0].by).toEqual(['p0', 'p1'])
    tick(g, { p0: { mz: 1 }, p1: { mz: 1 } }, 1)
    expect(a.z).toBeGreaterThan(29)
    const before = g.meter
    tap(g, 'p1')
    expect([a.held, b.held]).toEqual([null, null])
    expect(g.meter).toBeGreaterThan(before + 15)
  })
  it('does not reach through walls', () => {
    const g = calm(2)
    only(g, { x: 13.3, z: 16.9 })
    place(g.players[0], { x: 13.3, z: 15.4 }, { x: 13.3, z: 17 })
    place(g.players[1], { x: 13.5, z: 16.9 })
    tap(g, 'p0')
    expect(g.players[0].target).toBe(null)
  })
})

describe('sack and shove', () => {
  it('takes loot, and gives back only the latest small item after a 2 second hold', () => {
    const g = calm(2)
    only(g, { x: 13, z: 35.8 })
    const a = g.players[0]
    place(a, { x: 13, z: 36.4 }, HOUSE.sack)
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
    place(a, { x: 9, z: 33 }, HOUSE.sack)
    place(b, LIVING)
    sackFull(g, 200)
    tick(g)
    expect([viewFor(g, a).me.sack, viewFor(g, b).me.sack]).toEqual([200, 0])
  })
  it('shoving drops the held item and one pocket item, then cools down', () => {
    const g = calm(2)
    only(g, {}, {}, {})
    const [a, b] = g.players
    place(a, { x: 8, z: 28 }, { x: 9, z: 28 })
    place(b, { x: 9, z: 28 })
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
    place(g.players[0], { x: 24.4, z: 13.8 }, HOUSE.pranks[vase])
    tap(g, 'p0')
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
  it('things on a table break at a touch up there, or by shaking it from the floor', () => {
    const g = calm(2)
    only(g)
    const tea = HOUSE.pranks.findIndex((p) => p.kind === 'tea' && p.x < 20)
    const at = HOUSE.pranks[tea]
    place(g.players[0], { x: 13.2, z: 7 }, at, 4)
    tick(g)
    expect(g.players[0].target).toMatchObject({ act: 'prank', id: tea, hold: 0 })
    place(g.players[0], { x: 14.6, z: 4.8 }, at)
    tick(g)
    expect(g.players[0].target).toMatchObject({ act: 'prank', id: tea, hold: C.holdShake })
    hold(g, 'p0', C.holdShake + 0.1)
    expect(g.pranked[tea]).toBe(true)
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
    tick(g, {}, 200)
    expect(jobsLeft(g)).toBe(0)
    expect(['free', 'looking']).toContain(g.kid.act)
  })
  it('catches a burglar in the open, who drops everything and lands in the cage', () => {
    const g = start(3)
    g.traps = []
    only(g, {}, {})
    const a = g.players[0]
    place(a, { x: 38.5, z: 32 })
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
    place(a, { x: 33, z: 35 }); a.crouch = true
    a.input = null
    b.hole = 3; b.x = HOUSE.holes[3].x; b.z = HOUSE.holes[3].z
    Object.assign(g.kid, { pause: 0, x: 37.5, z: 34, yaw: -Math.PI / 2 })
    tick(g, { p0: { crouch: true } }, 6)
    expect([a.status, b.status]).toEqual(['free', 'free'])
    expect(g.kid.chase).toBe(null)
  })
  it('comes to look when he hears something', () => {
    const g = start(2)
    g.traps = []
    g.kid.pause = 0
    g.players.forEach((p) => (p.hole = 3))
    noise(g, 'dropBig', { x: 30, z: 20 })
    expect(g.kid.mode).toBe('look')
    tick(g, {}, 6)
    expect(Math.hypot(g.kid.x - 30, g.kid.z - 20)).toBeLessThan(2.5)
  })
  it('lets the longest caged go after a noisy 5 second hold', () => {
    const g = calm(3)
    only(g)
    const [a, b, c] = g.players
    capture(g, b); g.clock++
    capture(g, a)
    g.kid.pause = 1e9
    place(c, HOUSE.cageOut, { x: 5, z: 14.2 })
    hold(g, 'p2', 4.5)
    expect(b.status).toBe('caged')
    tick(g, { p2: { use: true } }, 0.7)
    expect([b.status, a.status]).toEqual(['free', 'caged'])
    expect(g.meter).toBeGreaterThan(5)
  })
})

describe('the cage', () => {
  it('is not camped: after a catch the kid goes elsewhere and lets a friend help', () => {
    const g = start(3)
    g.traps = []; g.cups = []; g.kid.trapT = 1e9
    only(g)
    const [a, b, c] = g.players
    c.hole = 3
    Object.assign(g.kid, { x: 8.5, z: 12.5 })
    capture(g, a)
    place(b, HOUSE.cageOut, { x: 5, z: 14.2 })
    tick(g, {}, C.kid.pause)
    hold(g, 'p1', C.holdFree + 0.1)
    expect([a.status, b.status]).toEqual(['free', 'free'])
    expect(dist(g.kid, HOUSE.cageOut)).toBeGreaterThan(8)
  })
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
    place(a, { x: 5.5, z: 21.6 }, HOUSE.holes[4])
    tap(g, 'p0')
    expect(a.hole).toBe(4)
    expect(viewFor(g, g.players[1]).players.find((p) => p.id === 'p0')!.hole).toBe(true)
    tick(g, { p0: { mx: 1 } }, 1)
    expect(a.x).toBe(5.5)
    tick(g, { p0: { jump: true } })
    expect(a.hole).toBe(5)
    tap(g, 'p0')
    expect(a.hole).toBe(null)
    expect(a.z).toBeLessThan(22.7)
    expect(Math.abs(a.x - 27.5)).toBeLessThan(1)
  })
})

describe('the cat', () => {
  it('hunts the culprit, swallows them for 120 seconds, and sleeps', () => {
    const g = calm(2)
    only(g, { at: 'pocket' })
    const [a, b] = g.players
    a.pockets[0] = 0
    b.hole = 3
    place(a, LIVING)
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
    expect(dist(a, HOUSE.spawn)).toBeLessThan(6)
  })
  it('cannot reach table tops, holes or deep under furniture, but gets you at the edge', () => {
    const hunt = (put: (p: Player) => void, over: Partial<Input> = {}) => {
      const g = calm(2)
      const [a, b] = g.players
      b.hole = 3
      put(a)
      Object.assign(g.cat, { st: 'hunting', t: 20, prey: 'p0', smell: 20, x: 30, z: 6 })
      tick(g, { p0: over }, 8)
      return a.status
    }
    expect(hunt((p) => place(p, { x: 38, z: 5.5 }, undefined, 4))).toBe('free')
    expect(hunt((p) => { p.hole = 1 })).toBe('free')
    expect(hunt((p) => { place(p, { x: 26, z: 1.4 }); p.crouch = true }, { crouch: true })).toBe('free')
    expect(hunt((p) => { place(p, { x: 26, z: 3.1 }); p.crouch = true }, { crouch: true })).toBe('eaten')
    expect(hunt((p) => place(p, { x: 30, z: 9 }))).toBe('eaten')
  })
  it('wakes from too much noise, and counts less per person in a bigger crew', () => {
    const [two, ten] = [calm(2), calm(10)]
    noise(two, 'shove', EXIT)
    noise(ten, 'shove', EXIT)
    expect(two.meter).toBe(C.noise.shove.cat)
    expect(ten.meter).toBeCloseTo(0.4 * C.noise.shove.cat)
    noise(two, 'shove', EXIT, 20)
    tick(two)
    expect(two.cat.st).toBe('waking')
  })
  it('meter fills from running, not walking, and drains in silence', () => {
    const g = calm(2)
    only(g)
    place(g.players[0], { x: 3, z: 20 })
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
      place(a, seed % 2 ? { x: 0.56, z: 30 } : { x: 43.4, z: 20 })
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
    place(a, { x: 7.5, z: 14.8 }); place(b, { x: 7.5, z: 17.4 })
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
    for (let i = 0; i < 160 / C.tick; i++) { if (a.status === 'free') place(a, { x: 13, z: 7.5 }); else lost++; g.cat.st = 'asleep'; g.meter = 0; tick(g) }
    expect(lost > 0 || g.chores.filter((c) => c.done >= c.need).length > 1).toBe(true)
  })
  it('the window opens when the quota is met or time runs short', () => {
    const g = calm(2)
    const a = g.players[0]
    place(a, { x: 11, z: 37.4 }, HOUSE.window)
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
    place(a, { x: 10, z: 28 })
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
    Object.assign(g.kid, { x: 9, z: 28 })
    tick(g, { [kid.id]: { yaw: Math.PI / 2, use: false } })
    expect(viewFor(g, kid).me.target).toMatchObject({ act: 'catch', id: a.id })
    tick(g, { [kid.id]: { yaw: Math.PI / 2, use: true } }, 0.6)
    expect(a.status).toBe('caged')
  })
  it('gets his attention back after a catch', () => {
    const g = start(3, 1, 'turns')
    capture(g, g.players.find((p) => p.status === 'free')!)
    expect(g.kid.calm).toBeGreaterThan(0)
    tick(g, {}, C.kid.pause + C.kid.calm + 1)
    expect(g.kid.calm).toBe(0)
  })
  it('is not told who is in a mouse hole, but can poke them out', () => {
    const g = start(2, 1, 'turns')
    const kid = g.players.find((p) => p.status === 'kid')!, a = g.players.find((p) => p.status === 'free')!
    a.hole = 4
    Object.assign(g.kid, { x: 5.5, z: 20.8, pause: 0 })
    g.chores = []
    tick(g)
    expect(viewFor(g, kid).players.map((p) => p.id)).toEqual([kid.id])
    tick(g, { [kid.id]: { yaw: 0, use: false } })
    tick(g, { [kid.id]: { yaw: 0, use: true } }, C.kid.poke + 0.2)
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

describe('pockets by wheel and number', () => {
  const setup = () => { const g = calm(2); only(g, {}, {}, {}, {}); const a = g.players[0]; a.pockets = [0, null, 2]; g.loot[0].at = g.loot[2].at = 'pocket'; place(a, { x: 15, z: 30 }); return { g, a } }
  const roll = (g: Game, pocket: number) => tick(g, { p0: { pocket } })
  it('the wheel steps through pocketed items and back to empty hands', () => {
    const { g, a } = setup()
    const seen = [WHEEL.next, WHEEL.next, WHEEL.next, WHEEL.prev].map((w) => { roll(g, w); return a.held })
    expect(seen).toEqual([0, 2, null, 2])
    roll(g, WHEEL.prev); roll(g, WHEEL.prev)
    expect([a.held, a.pockets]).toEqual([null, [0, null, 2]])
  })
  it('keeps working after the item from a pocket is dropped or stashed', () => {
    const { g, a } = setup()
    roll(g, WHEEL.prev)
    expect([a.held, a.home]).toEqual([2, 2])
    place(a, { x: 13, z: 36.4 }, HOUSE.sack)
    tap(g, 'p0')
    expect([a.held, a.home, g.loot[2].at]).toEqual([null, null, 'sack'])
    roll(g, WHEEL.next)
    expect(a.held).toBe(0)
  })
  it('never stores something new by wheel, but numbers do, and swap when full', () => {
    const { g, a } = setup()
    a.held = 1; Object.assign(g.loot[1], { at: 'held', by: ['p0'] })
    roll(g, WHEEL.next)
    expect(a.held).toBe(1)
    roll(g, 0)
    expect([a.held, a.pockets]).toEqual([0, [1, null, 2]])
    roll(g, 1)
    expect([a.held, a.pockets]).toEqual([null, [1, 0, 2]])
    expect(g.loot.map((l) => l.at)).toEqual(['pocket', 'pocket', 'pocket', 'floor'])
  })
})

describe('the lazy cat', () => {
  const hunting = (at: Vec, prey = 'p0') => { const g = calm(3); only(g, { kind: 'toy', value: 0, at: 'held', by: ['p0'] }); g.players[1].hole = g.players[2].hole = 3; Object.assign(g.cat, { st: 'hunting', t: C.cat.hunt, prey, ...at }); return g }
  it('forgets its prey for a thrown toy, until somebody else comes near', () => {
    const g = hunting({ x: 26, z: 10 })
    const [a, b] = g.players
    a.held = 0
    place(a, { x: 34, z: 10 }, { x: 34, z: 14 })
    tick(g)
    expect(a.target?.act).toBe('throw')
    tap(g, 'p0')
    expect(g.cat).toMatchObject({ st: 'playing', forgot: 'p0', prey: null })
    tick(g, {}, 6)
    expect([g.cat.st, a.status]).toEqual(['playing', 'free'])
    b.hole = null
    place(b, { x: g.cat.x - 5, z: g.cat.z })
    tick(g, {}, 0.2)
    expect(g.cat).toMatchObject({ st: 'hunting', prey: 'p1' })
  })
  it('leaves the thrower time to get away, even with a wall or furniture in front', () => {
    for (const [at, look] of [[{ x: 12, z: 17 }, { x: 20, z: 17 }], [{ x: 24, z: 4.4 }, { x: 24, z: 0 }], [{ x: 30, z: 15.4 }, { x: 30, z: 16 }]] as const) {
      const g = hunting({ x: at.x + 3, z: at.z + (at.z < 16 ? 1 : 3) })
      const a = g.players[0]
      a.held = 0
      place(a, at, look)
      tick(g); tap(g, 'p0')
      expect(g.cat.st, JSON.stringify(at)).toBe('playing')
      tick(g, {}, C.cat.headStart - 1)
      expect([a.status, g.cat.st], JSON.stringify(at)).toEqual(['free', 'playing'])
    }
  })
  it('a toy thrown along a wall flies ahead', () => {
    const g = hunting({ x: 8, z: 20 })
    const a = g.players[0]
    a.held = 0
    place(a, { x: 4, z: 16.6 }, { x: 20, z: 17.4 })
    tick(g); tap(g, 'p0')
    expect(dist(g.loot[0], a)).toBeGreaterThan(3)
  })
  it('tires of the toy, which is then gone, and sleeps', () => {
    const g = hunting({ x: 34, z: 10 })
    const a = g.players[0]
    a.held = 0
    place(a, { x: 38, z: 10.5 }, { x: 33, z: 11 })
    tick(g); tap(g, 'p0')
    a.hole = 1
    tick(g, {}, C.cat.play + 12)
    expect(g.loot[0].at).toBe('gone')
    expect(g.cat.st).toBe('asleep')
  })
  it('goes back to sleep after 30 seconds without finding anyone', () => {
    const g = hunting({ x: 30, z: 10 })
    g.players[0].hole = 3
    g.loot[0].at = 'gone'
    tick(g, {}, C.cat.giveUp - 2)
    expect(g.cat.st).toBe('hunting')
    tick(g, {}, 20)
    expect(g.cat.st).toBe('asleep')
  })
  it('cannot open doors', () => {
    const g = hunting({ x: 41, z: 20 })
    g.loot[0].at = 'gone'
    g.doors.fill(false)
    place(g.players[0], { x: 40, z: 28 })
    g.cat.smell = 20
    tick(g, {}, 12)
    expect(g.doors.some(Boolean)).toBe(false)
    expect(g.players[0].status).toBe('free')
    expect(g.house.roomAt(g.cat)!.kind).toBe('hall')
  })
  it('lets go sooner when its belly is scratched, and sooner still by two', () => {
    const wait = (n: number, scratch: boolean) => {
      const g = calm(3)
      g.players.slice(0, n).forEach((p) => eat(g, p))
      let t = 0
      for (; g.players[0].status === 'eaten' && t < 130; t += C.tick) tick(g, scratch ? { p0: { use: true }, p1: { use: true } } : {})
      return t
    }
    const [idle, one, two] = [wait(1, false), wait(1, true), wait(2, true)]
    expect(idle).toBeCloseTo(120, 0)
    expect(one).toBeCloseTo(120 / (1 + C.cat.scratch), 0)
    expect(two).toBeCloseTo(120 / (1 + 2 * C.cat.scratch), 0)
  })
})

describe('secret missions', () => {
  const give = (g: Game, id: string, kind: MissionKind, need: number, who: string | null = null) => { const p = g.players.find((q) => q.id === id)!; p.mission = { kind, text: 'secret ' + kind, need, done: kind === 'selfish' ? 1 : 0, who, seen: [] }; return p }
  it('everyone gets one, different while they last, and nobody else is told', () => {
    const g = start(10, 5)
    const kinds = g.players.map((p) => p.mission!.kind)
    expect(new Set(kinds).size).toBe(10)
    const [a, b] = g.players
    expect(viewFor(g, a).me.mission!.text).toBe(a.mission!.text)
    b.mission!.text = 'unique words'
    expect(JSON.stringify(viewFor(g, a))).not.toContain('unique words')
    expect(start(2, 1, 'turns').players.map((p) => !!p.mission).sort()).toEqual([false, true])
  })
  it('pays when done and out, and the reveal tells everybody', () => {
    const g = calm(3)
    const a = give(g, 'p0', 'power', 1), b = give(g, 'p1', 'power', 1), c = give(g, 'p2', 'last', 1)
    a.mission!.done = 1
    sackFull(g, 300)
    escape(g, a); escape(g, b); escape(g, c)
    const pay = C.mission.reward[0]
    expect([a.money, b.money, c.money]).toEqual([100 + pay, 100, 100 + pay])
    expect(g.reveal!.rows.map((r) => r.mission)).toEqual([{ text: 'secret power', done: true, paid: pay }, { text: 'secret power', done: false, paid: 0 }, { text: 'secret last', done: true, paid: pay }])
  })
  it('counts shoves of the right person, taking loot back, and staying selfish', () => {
    const g = calm(3)
    only(g, { x: 13, z: 35.8 })
    const a = give(g, 'p0', 'shove', 2, 'p1')
    const [, b, c] = g.players
    const shove = (q: Player) => { a.shoveCd = 0; place(a, { x: 8, z: 28 }, { x: 9, z: 28 }); place(q, { x: 9, z: 28 }); tap(g, 'p0'); place(q, { x: 3, z: 33 }) }
    place(b, { x: 3, z: 33 }); shove(c); expect(a.mission!.done).toBe(0)
    shove(b); shove(b); expect(a.mission!.done).toBe(2)
    give(g, 'p0', 'shove', 2, 'p1')
    b.status = 'escaped'
    shove(c); shove(c); expect(a.mission!.done).toBe(2)
    give(g, 'p0', 'selfish', 1)
    a.held = 0; Object.assign(g.loot[0], { at: 'held', by: ['p0'] })
    place(a, { x: 13, z: 36.4 }, HOUSE.sack)
    tap(g, 'p0')
    expect(a.mission!.done).toBe(0)
    give(g, 'p0', 'sneak', 2)
    for (let i = 0; i < 2; i++) { hold(g, 'p0', C.holdTake + 0.1); tap(g, 'p0') }
    expect(a.mission!.done).toBe(1) // the same coin twice counts once
  })
})

describe('the power', () => {
  it('goes out for 20 seconds, then the fuse needs to cool', () => {
    const g = calm(2)
    only(g)
    const a = g.players[0]
    place(a, { x: g.house.fuse.x, z: g.house.fuse.z - 1.1 }, g.house.fuse)
    hold(g, 'p0', C.power.hold + 0.1)
    expect(g.dark).toBeGreaterThan(19)
    expect(viewFor(g, g.players[1]).dark).toBe(20)
    tick(g, {}, C.power.out)
    expect(g.dark).toBeLessThanOrEqual(0)
    expect(a.target).toMatchObject({ act: 'locked' })
    tick(g, {}, C.power.cool)
    expect(a.target).toMatchObject({ act: 'fuse' })
  })
  it.each(MAPS)('sends the kid to the fuse box, who sees less on the way (%s)', (map) => {
    const g = start(2, 1, 'computer', map)
    g.traps = []; g.cups = []; g.kid.trapT = 1e9; g.kid.pause = 0
    g.players.forEach((p) => (p.hole = 0))
    Object.assign(g.kid, { x: g.house.fuse.x - 9, z: g.house.fuseSpot.z - 1 })
    g.dark = C.power.out
    tick(g, {}, 8)
    expect(g.dark).toBe(0)
    Object.assign(g.kid, { x: 25, z: 20, yaw: Math.PI / 2, mode: 'jobs', goal: null })
    const p = g.players[0]
    p.hole = null
    const seenAt = (dark: number) => { g.dark = dark; g.kid.chase = null; g.kid.mode = 'jobs'; g.kid.act = 'walking'; Object.assign(g.kid, { x: 25, z: 20, yaw: Math.PI / 2 }); place(p, { x: 31, z: 20 }); tick(g); return g.kid.chase }
    expect(seenAt(10)).toBe(null)
    expect(seenAt(0)).toBe('p0')
  })
})

describe('paper cups', () => {
  const under = (n = 2) => {
    const g = calm(n)
    only(g)
    g.cups = [{ id: 0, x: 30, z: 20, y: 0, who: null }, { id: 1, x: 12, z: 30, y: 0, who: null }]
    const a = g.players[0]
    g.players.slice(1).forEach((p) => (p.hole = 0))
    place(a, { x: 29, z: 20 }, { x: 30, z: 20 })
    tap(g, 'p0')
    return { g, a }
  }
  it('fool the kid and the cat while you sit still', () => {
    const { g, a } = under()
    expect(a.cup).toBe(0)
    tick(g, {}, 1)
    Object.assign(g.kid, { x: 26, z: 20, yaw: Math.PI / 2, pause: 0, trapT: 1e9 })
    Object.assign(g.cat, { st: 'hunting', t: 60, x: 34, z: 20 })
    g.chores = [{ id: 0, label: 'x', x: 26.5, z: 20, need: 99, done: 0, prank: -1 }]
    tick(g, {}, 6)
    expect([a.status, g.kid.chase, g.cat.prey]).toEqual(['free', null, null])
  })
  it('keep what you do inside to yourself', () => {
    const { g, a } = under()
    g.loot.push({ id: 0, kind: 'ring', big: false, value: 50, at: 'pocket', by: [], x: 0, z: 0, y: 0 })
    a.pockets[0] = 0
    tick(g, { p0: { pocket: 0 } }); tick(g, { p0: { pocket: WHEEL.next } })
    expect([a.held, a.pockets[0]]).toEqual([null, 0])
    expect(lootInView(g)).toEqual([])
  })
  it('are not lifted through a wall', () => {
    const { g, a } = under()
    g.cups[0].who = null
    g.cups[1] = { id: 1, x: 7.5, z: 16.9, y: 0, who: 'p0' }
    Object.assign(a, { cup: 1, x: 7.5, z: 16.9, crouch: true, movedAt: g.clock - 5 })
    g.chores = []
    Object.assign(g.kid, { x: 7.5, z: 14.5, yaw: Math.PI, pause: 0, trapT: 1e9, mode: 'look', goal: { x: 7.5, z: 15.5 }, search: 0 })
    tick(g, {}, 1.5)
    expect(a.status).toBe('free')
  })
  it('give you away when you walk in his sight', () => {
    const { g, a } = under()
    tick(g, {}, 1)
    g.chores = []
    Object.assign(g.kid, { x: 26, z: 20, yaw: Math.PI / 2, pause: 0, mode: 'look', goal: { x: 26, z: 20 }, search: 9 })
    tick(g, { p0: { mx: 1 } }, 0.3)
    expect(g.kid.suspect).toBe('p0')
    tick(g, {}, 4)
    expect(a.status).toBe('caged')
    expect(g.cups.map((c) => c.id)).toEqual([1])
  })
  it('come along slowly, fall off when shoved, and stay behind when thrown off', () => {
    const { g, a } = under()
    tick(g, { p0: { mx: 1, jump: true } }, 1)
    expect(a.x).toBeGreaterThan(30.8)
    expect(a.x).toBeLessThan(31.6)
    expect(a.y).toBe(0)
    expect(g.cups[0].x).toBeCloseTo(a.x)
    const b = g.players[1]
    b.hole = null
    place(b, { x: a.x - 1, z: 20 }, a)
    tap(g, 'p1')
    expect([a.cup, g.cups[0].who]).toEqual([null, null])
  })
  it('look all the same to a player who is the kid, who has to check them', () => {
    const g = start(2, 1, 'turns')
    const kid = g.players.find((p) => p.status === 'kid')!, a = g.players.find((p) => p.status === 'free')!
    g.traps = []; g.chores = []; g.kid.pause = 0
    g.cups = [{ id: 0, x: 30, z: 20, y: 0, who: a.id }, { id: 1, x: 34, z: 20, y: 0, who: null }]
    Object.assign(a, { cup: 0, x: 30, z: 20 })
    const check = (x: number) => { Object.assign(g.kid, { x, z: 20 }); tick(g, { [kid.id]: { yaw: Math.PI / 2, use: false } }); tick(g, { [kid.id]: { yaw: Math.PI / 2, use: true } }, C.cup.check + 0.1) }
    tick(g)
    const v = viewFor(g, kid)
    expect(v.players.map((p) => p.id)).toEqual([kid.id])
    expect(v.cups.map((c) => Object.keys(c).join())).toEqual(['id,x,z,y', 'id,x,z,y'])
    check(32.4)
    expect(g.cups.map((c) => c.id)).toEqual([0])
    check(28.4)
    expect(a.status).toBe('caged')
  })
})

describe('host options', () => {
  it('auto picks a bigger house for more players, with more chores', () => {
    expect([2, 4, 5, 7, 8, 10].map(mapFor)).toEqual(['cottage', 'cottage', 'house', 'house', 'mansion', 'mansion'])
    const chores = MAPS.map((m) => start(4, 1, 'computer', m).chores.length)
    expect(chores).toEqual([6, 8, 11])
  })
  it('sets fewer or more traps', () => {
    const count = (level: 'few' | 'normal' | 'many') => { const g = createGame(seeded(3)); g.trapLevel = level; g.mapPick = 'house'; addPlayer(g, 'a', 'A'); addPlayer(g, 'b', 'B'); startMatch(g); return g.traps.length }
    const [few, normal, many] = [count('few'), count('normal'), count('many')]
    expect(few).toBeLessThan(normal)
    expect(normal).toBeLessThan(many)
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
  it.each([[2, 1, 'computer', 'cottage'], [5, 3, 'computer', 'house'], [10, 4, 'computer', 'mansion'], [3, 5, 'turns', 'cottage'], [10, 6, 'turns', 'house']] as const)('%i players can finish (seed %i, %s, %s)', (n, seed, mode, map) => {
    const g = start(n, seed, mode, map)
    const minds = g.players.map(newBot)
    for (let i = 0; i < LAYOUTS[g.house.id].time / C.tick + 5 && g.phase === 'night'; i++) {
      const loot = lootInView(g), house = houseInfo(g)
      g.players.forEach((p, k) => (p.input = botInput(viewFor(g, p), { you: p.id, quota: g.quota, map: g.house.id }, loot, house, minds[k])))
      step(g, C.tick)
      g.fx = []
      // Every item is in exactly one place, and nobody leaves the house.
      for (const l of g.loot) if (l.at === 'held') for (const id of l.by) expect(g.players.find((p) => p.id === id)!.held).toBe(l.id)
      for (const p of [...g.players, g.kid, g.cat]) expect(Number.isFinite(p.x) && p.x > 0 && p.x < g.house.w && p.z > 0 && p.z < g.house.d).toBe(true)
      for (const p of g.players) expect(p.y >= 0 && p.y < 10).toBe(true)
      for (const c of g.cups) expect(c.who === null || g.players.find((p) => p.id === c.who)!.cup === c.id).toBe(true)
    }
    expect(['reveal', 'end']).toContain(g.phase)
  })
})
