import { describe, expect, it } from 'vitest'
import { botInput, newBot } from '../shared/bot.ts'
import { C } from '../shared/constants.ts'
import { HOUSE, findPath, lineOfSight, moveBody, type Vec } from '../shared/house.ts'
import { addPlayer, capture, createGame, dropPlayer, lootInView, noise, removePlayer, returnPlayer, sackValue, startMatch, startNight, step, viewFor, type Game, type Input, type Loot, type Player } from '../shared/sim.ts'

const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const start = (n: number, seed = 1) => {
  const g = createGame(seeded(seed))
  for (let i = 0; i < n; i++) addPlayer(g, `p${i}`, `P${i}`)
  startMatch(g)
  return g
}
const input = (over: Partial<Input> = {}): Input => ({ seq: 1, mx: 0, mz: 0, yaw: 0, crouch: false, use: false, pocket: -1, ...over })
const lookAt = (p: Vec, t: Vec) => Math.atan2(t.x - p.x, t.z - p.z)
const tick = (g: Game, inputs: Record<string, Partial<Input>> = {}, seconds = C.tick) => {
  for (let i = 0; i < Math.round(seconds / C.tick); i++) {
    for (const p of g.players) if (p.connected) p.input = input({ yaw: p.yaw, ...inputs[p.id] })
    step(g, C.tick)
  }
}
const tap = (g: Game, id: string, over: Partial<Input> = {}) => { tick(g, { [id]: { ...over, use: false } }); tick(g, { [id]: { ...over, use: true } }); tick(g, { [id]: { ...over, use: false } }) }
const place = (p: Player, at: Vec, look?: Vec) => { p.x = at.x; p.z = at.z; if (look) p.yaw = lookAt(at, look) }
/** One known item on the floor, everything else gone. */
const only = (g: Game, ...items: Partial<Loot>[]) => {
  g.loot = items.map((o, id) => ({ id, kind: 'ring', big: false, value: 50, at: 'floor', by: [], x: 9, z: 23, ...o }))
}
const sackFull = (g: Game, value: number) => { g.loot.push({ id: g.loot.length, kind: 'harp', big: true, value, at: 'sack', by: [], x: 0, z: 0 }); g.sack.push(g.loot.length - 1) }
const escape = (g: Game, p: Player) => { place(p, { x: 1.4, z: 26.5 }, HOUSE.window); tick(g, { [p.id]: { use: false } }); tick(g, { [p.id]: { use: true } }, C.holdEscape + 0.2) }

describe('house', () => {
  it('lets the giant reach every room, and extras only when they are open', () => {
    for (const r of HOUSE.rooms) {
      const mid = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }
      expect(findPath(HOUSE.bedside, mid, 'giant', true).length, r.id).toBeGreaterThan(0)
      if (r.extra) expect(findPath(HOUSE.bedside, mid, 'giant', false).length, r.id).toBe(0)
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

describe('loot', () => {
  it.each([2, 3, 5, 10])('spawns enough for %i players', (n) => {
    const g = start(n)
    const small = g.loot.filter((l) => !l.big).reduce((s, l) => s + l.value, 0)
    const all = g.loot.reduce((s, l) => s + l.value, 0)
    expect(g.quota).toBe(100 * n)
    expect(small).toBeGreaterThanOrEqual(1.2 * g.quota)
    expect(all).toBeGreaterThanOrEqual(2.5 * g.quota)
  })
  it('goes from floor to hand to pocket and back, hidden from others while pocketed', () => {
    const g = start(2)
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
    tick(g, { p0: { pocket: 1 } })
    expect(a.held).toBe(0)
  })
  it('needs two burglars for big loot, and drops it loudly when one lets go', () => {
    const g = start(2)
    only(g, { big: true, kind: 'harp', value: 200, x: 9, z: 23 })
    const [a, b] = g.players
    place(a, { x: 8, z: 23 }, { x: 9, z: 23 })
    place(b, { x: 10, z: 23 }, { x: 9, z: 23 })
    tap(g, 'p0')
    tick(g, { p0: { mz: 1 } }, 1)
    expect(a.z).toBeCloseTo(23)
    tap(g, 'p1')
    expect(g.loot[0].by).toEqual(['p0', 'p1'])
    tick(g, { p0: { mz: 1 }, p1: { mz: 1 } }, 1)
    expect(a.z).toBeGreaterThan(24)
    tick(g, { p0: { pocket: 0 } })
    expect(a.pockets[0]).toBe(null)
    const before = g.meter
    tap(g, 'p1')
    expect(a.held).toBe(null)
    expect(b.held).toBe(null)
    expect(g.meter).toBeGreaterThan(before + 20)
  })
})

describe('sack', () => {
  it('takes loot, and gives back only the latest small item after a 2 second hold', () => {
    const g = start(2)
    only(g, { x: 5, z: 29 }, { x: 0, z: 0 })
    const a = g.players[0]
    place(a, { x: 5, z: 29.6 }, HOUSE.sack)
    a.held = 0
    g.loot[0].at = 'held'
    g.loot[0].by = ['p0']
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
    const g = start(2)
    const [a, b] = g.players
    place(a, { x: 8, z: 29 }, HOUSE.sack)
    place(b, { x: 10, z: 8 })
    sackFull(g, 200)
    tick(g)
    expect(viewFor(g, a).me.sack).toBe(200)
    expect(viewFor(g, b).me.sack).toBe(0)
  })
})

describe('shove', () => {
  it('drops the held item and one pocket item, makes noise, then cools down', () => {
    const g = start(2)
    only(g, {}, {}, {})
    const [a, b] = g.players
    place(a, { x: 8, z: 25 }, { x: 9, z: 25 })
    place(b, { x: 9, z: 25 })
    b.held = 0; g.loot[0].at = 'held'; g.loot[0].by = ['p1']
    b.pockets = [1, 2, null]; g.loot[1].at = g.loot[2].at = 'pocket'
    tap(g, 'p0')
    expect(b.held).toBe(null)
    expect(b.pockets.filter((x) => x !== null)).toHaveLength(1)
    expect(b.x).toBeGreaterThan(9.3)
    expect(g.meter).toBeGreaterThan(10)
    expect(a.shoveCd).toBeGreaterThan(2)
  })
})

describe('noise and giant', () => {
  it('fills from running, not walking, and drains in silence', () => {
    const g = start(2)
    only(g)
    place(g.players[0], { x: 3, z: 19 })
    tick(g, { p0: { mx: 0.6 } }, 2)
    expect(g.meter).toBe(0)
    tick(g, { p0: { mx: 1 } }, 3)
    expect(g.meter).toBeCloseTo(3 * C.noise.run, 0)
    const loud = g.meter
    tick(g, {}, 3)
    expect(g.meter).toBeCloseTo(loud - 2 * C.drain, 0)
  })
  it('counts less noise per person in a bigger crew', () => {
    const [two, ten] = [start(2), start(10)]
    noise(two, 10, two.players[0])
    noise(ten, 10, ten.players[0])
    expect(two.meter).toBe(10)
    expect(ten.meter).toBeCloseTo(4)
  })
  it('wakes, hunts for 45 seconds, then sleeps again at 30', () => {
    const g = start(2)
    only(g)
    place(g.players[0], { x: 2, z: 5 })
    place(g.players[1], { x: 2, z: 7 })
    g.players.forEach((p) => (p.crouch = true))
    noise(g, 1000, { x: 10, z: 3 })
    const quiet = { p0: { crouch: true }, p1: { crouch: true } }
    tick(g, quiet)
    expect(g.giant.st).toBe('waking')
    tick(g, quiet, C.giantGetUp + 1)
    expect(g.giant.st).toBe('awake')
    tick(g, quiet, C.giantHunt)
    expect(g.giant.st).toBe('returning')
    for (let i = 0; i < 600 && g.giant.st !== 'asleep'; i++) tick(g, quiet)
    expect(g.giant.st).toBe('asleep')
    expect(g.meter).toBeGreaterThan(27)
    expect(g.players.every((p) => p.status === 'free')).toBe(true)
  })
  it('cages a burglar in the open, who drops everything', () => {
    const g = start(3)
    only(g, {}, {})
    const a = g.players[0]
    place(a, { x: 10, z: 3 })
    a.pockets = [0, 1, null]
    g.loot[0].at = g.loot[1].at = 'pocket'
    noise(g, 1000, a)
    for (let i = 0; i < 700 && a.status === 'free'; i++) tick(g)
    expect(a.status).toBe('caged')
    expect(a.pockets).toEqual([null, null, null])
    expect(g.loot.every((l) => l.at === 'floor' && Math.hypot(l.x - 10, l.z - 3) < 2)).toBe(true)
  })
  it('frees the longest caged after a noisy 5 second hold', () => {
    const g = start(3)
    only(g)
    const [a, b, c] = g.players
    capture(g, b); g.clock++
    capture(g, a)
    place(c, { x: 40, z: 5.8 }, { x: 40, z: 4 })
    tick(g, { p2: { use: false } })
    tick(g, { p2: { use: true } }, 4.5)
    expect(b.status).toBe('caged')
    tick(g, { p2: { use: true } }, 0.7)
    expect(b.status).toBe('free')
    expect(a.status).toBe('caged')
    expect(g.meter).toBeGreaterThan(10)
  })
})

describe('end of a night', () => {
  it('pays escaped burglars an even share plus their own pockets', () => {
    const g = start(3)
    only(g, { value: 40, at: 'pocket' })
    sackFull(g, 301)
    const [a, b, c] = g.players
    a.pockets[0] = 0
    capture(g, c)
    escape(g, a)
    expect(g.phase).toBe('night')
    escape(g, b)
    expect(g.phase).toBe('reveal')
    expect(g.reveal!.success).toBe(true)
    expect([a.money, b.money, c.money]).toEqual([190, 150, 0])
    startNight(g)
    expect(g.quota).toBe(450)
    expect(c.status).toBe('free')
  })
  it('fails when the sack is short, and nobody is paid', () => {
    const g = start(2)
    only(g, { value: 60, at: 'pocket' })
    g.players[0].pockets[0] = 0
    sackFull(g, 199)
    g.players.forEach((p) => escape(g, p))
    expect(g.phase).toBe('end')
    expect(g.reveal!.success).toBe(false)
    expect(g.players.map((p) => p.money)).toEqual([0, 0])
  })
  it('fails when everyone is caged, even with a full sack', () => {
    const g = start(2)
    sackFull(g, 999)
    g.players.forEach((p) => capture(g, p))
    tick(g)
    expect(g.reveal!.success).toBe(false)
  })
  it('ends at sunrise and gives nothing to those still inside', () => {
    const g = start(2)
    sackFull(g, 200)
    escape(g, g.players[0])
    g.time = 0.01
    tick(g)
    expect(g.players.map((p) => p.money)).toEqual([200, 0])
  })
  it('ends the match after the third night', () => {
    const g = start(2)
    for (let n = 0; n < 3; n++) { if (n) startNight(g); sackFull(g, 5000); g.players.forEach((p) => escape(g, p)) }
    expect(g.phase).toBe('end')
    expect(g.reveal!.success).toBe(true)
  })
})

describe('leaving', () => {
  it('freezes a dropped burglar, who can come back to the same spot', () => {
    const g = start(3)
    const a = g.players[0]
    const at = { x: a.x, z: a.z }
    dropPlayer(g, 'p0')
    tick(g, {}, 1)
    expect({ x: a.x, z: a.z }).toEqual(at)
    returnPlayer(g, 'p0')
    expect(a.status).toBe('free')
  })
  it('drops the loot of a removed burglar and keeps their money for the next night', () => {
    const g = start(3)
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
})

describe('across nights', () => {
  it('does not pay a leaver again, nor crash on their old pockets', () => {
    const g = start(3)
    sackFull(g, 300)
    const [a, b, c] = g.players
    a.pockets = [g.loot.length - 2, 0, 1]
    escape(g, a)
    removePlayer(g, a.id)
    escape(g, b); escape(g, c)
    const paid = a.money
    expect(paid).toBeGreaterThan(100)
    startNight(g)
    g.loot = []
    g.sack = []
    sackFull(g, 400)
    escape(g, b); escape(g, c)
    expect(a.money).toBe(paid)
    expect(b.money).toBe(100 + 200)
    returnPlayer(g, a.id)
    expect(() => viewFor(g, a)).not.toThrow()
  })
  it('lists a rich player who missed the last night in the final standings', () => {
    const g = start(3)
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
  it('does not reach through walls', () => {
    const g = start(2)
    only(g, { x: 4, z: 14.9 })
    place(g.players[0], { x: 4, z: 13.4 }, { x: 4, z: 15 })
    place(g.players[1], { x: 4.2, z: 14.9 })
    tap(g, 'p0')
    expect(g.players[0].held).toBe(null)
    expect(g.players[0].target).toBe(null)
  })
})

describe('whole night with bots', () => {
  it.each([[2, 1], [2, 2], [5, 3], [10, 4], [10, 5]])('%i players can finish (seed %i)', (n, seed) => {
    const g = start(n, seed)
    const minds = g.players.map(newBot)
    for (let i = 0; i < C.nightLength / C.tick + 5 && g.phase === 'night'; i++) {
      const loot = lootInView(g)
      g.players.forEach((p, k) => (p.input = botInput(viewFor(g, p), { you: p.id, quota: g.quota, extra: g.doors.extra }, loot, minds[k])))
      step(g, C.tick)
      g.fx = []
      for (const p of g.players) expect(Number.isFinite(p.x) && p.x > 0 && p.x < 60 && p.z > 0 && p.z < 32).toBe(true)
    }
    console.log(n, 'players', g.phase, 'left', Math.round(g.time), 'sack', g.reveal!.sack, '/', g.reveal!.quota, g.reveal!.rows.map((r) => r.status[0]).join(''))
    expect(['reveal', 'end']).toContain(g.phase)
    expect(g.reveal!.sack).toBeGreaterThan(g.quota * 0.5)
  })
})
