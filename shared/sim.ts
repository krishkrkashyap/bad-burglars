import { C } from './constants.ts'
import { HOUSE, clearWalk, dist, findPath, hidden, lineOfSight, moveBody, nearest, randomSpot, underCover, type Doors, type Vec } from './house.ts'

// The rules. No networking, no rendering, no clock: state in, state out.

export type Phase = 'lobby' | 'night' | 'reveal' | 'end'
export type Status = 'free' | 'caged' | 'escaped' | 'spectator'
export type LootKind = 'coin' | 'ring' | 'spoon' | 'painting' | 'harp'
export type GiantState = 'asleep' | 'waking' | 'awake' | 'returning'
export type Action = 'stash' | 'escape' | 'free' | 'grab' | 'take' | 'open' | 'close' | 'shove' | 'drop' | 'rattle'

export interface Input { seq: number; mx: number; mz: number; yaw: number; crouch: boolean; use: boolean; pocket: number }
export interface Loot extends Vec { id: number; kind: LootKind; big: boolean; value: number; at: 'floor' | 'held' | 'pocket' | 'sack'; by: string[] }
export interface Fx extends Vec { k: string; id?: string }
export interface Target { act: Action; id: number | string; label: string; hold: number }

export interface Player extends Vec {
  id: string
  name: string
  color: number
  connected: boolean
  gone: boolean
  status: Status
  money: number
  yaw: number
  crouch: boolean
  moving: number // 0 still, 1 walking, 2 running
  kx: number // knock-back speed
  kz: number
  pockets: (number | null)[]
  held: number | null
  lastSack: number
  shoveCd: number
  voice: number
  cagedAt: number
  input: Input | null
  used: boolean
  holdKey: string
  holdT: number
  ack: number
  target: Target | null
}

export interface Giant extends Vec {
  st: GiantState
  yaw: number
  t: number
  chase: string | null
  goal: Vec | null
  path: Vec[]
  repath: number
  search: number
  pause: number
}

export interface RevealRow { id: string; name: string; color: number; status: 'escaped' | 'caged' | 'away'; pockets: { kind: LootKind; value: number }[]; earned: number; money: number }
export interface Reveal { success: boolean; sack: number; quota: number; share: number; rows: RevealRow[]; last: boolean }

export interface Game {
  phase: Phase
  night: number
  time: number
  quota: number
  crew: number
  noiseMul: number
  meter: number
  quiet: number
  lastNoise: Vec
  players: Player[]
  loot: Loot[]
  sack: number[]
  doors: Doors
  giant: Giant
  fx: Fx[]
  reveal: Reveal | null
  revealT: number
  lootVersion: number
  roomVersion: number
  rng: () => number
  clock: number
}

const newGiant = (): Giant => ({ ...HOUSE.bedside, st: 'asleep', yaw: 0, t: 0, chase: null, goal: null, path: [], repath: 0, search: 0, pause: 0 })
const closedDoors = (extra: boolean): Doors => ({ open: HOUSE.doors.map((d) => !!d.startOpen), extra })

export function createGame(rng: () => number = Math.random): Game {
  return {
    phase: 'lobby', night: 0, time: 0, quota: 0, crew: 0, noiseMul: 1, meter: 0, quiet: 0, lastNoise: { ...HOUSE.bedside },
    players: [], loot: [], sack: [], doors: closedDoors(false), giant: newGiant(), fx: [], reveal: null, revealT: 0,
    lootVersion: 0, roomVersion: 0, rng, clock: 0,
  }
}

export const active = (g: Game) => g.players.filter((p) => !p.gone)
const free = (g: Game) => g.players.filter((p) => p.status === 'free' && !p.gone)
const find = (g: Game, id: string | null) => g.players.find((p) => p.id === id)
const lootById = (g: Game, id: number | null) => (id === null ? undefined : g.loot[id])
export const sackValue = (g: Game) => g.sack.reduce((n, id) => n + g.loot[id].value, 0)

// ---- Joining and leaving ----

export function addPlayer(g: Game, id: string, name: string): Player {
  const used = new Set(active(g).map((p) => p.color))
  let color = 0
  while (used.has(color)) color++
  const p: Player = {
    id, name, color, connected: true, gone: false, status: 'spectator', money: 0, ...spawnSpot(color), yaw: Math.PI / 2, crouch: false, moving: 0, kx: 0, kz: 0,
    pockets: Array(C.pockets).fill(null), held: null, lastSack: 0, shoveCd: 0, voice: 0, cagedAt: 0,
    input: null, used: false, holdKey: '', holdT: 0, ack: 0, target: null,
  }
  if (g.phase === 'lobby') p.status = 'free'
  g.players.push(p)
  g.roomVersion++
  return p
}

function spawnSpot(i: number): Vec {
  return { x: HOUSE.spawn.x + ((i % 5) - 2) * 1.9, z: HOUSE.spawn.z + (i < 5 ? -1.1 : 1.1) }
}

/** Connection lost: the burglar freezes where they stand. */
export function dropPlayer(g: Game, id: string) {
  const p = find(g, id)
  if (!p) return
  p.connected = false
  p.input = null
  p.voice = 0
  p.moving = 0
  p.holdT = 0
  g.roomVersion++
}

/** Gone for good this night. An escaped burglar is still paid, and money is kept for a return. */
export function removePlayer(g: Game, id: string) {
  const p = find(g, id)
  if (!p) return
  if (p.status === 'free') dropEverything(g, p)
  p.gone = true
  p.connected = false
  p.input = null
  if (p.status !== 'escaped') p.status = 'spectator'
  if (g.phase === 'lobby') g.players = g.players.filter((q) => q !== p)
  g.roomVersion++
  if (g.phase === 'night') checkNightOver(g)
}

/** Someone removed earlier comes back: same money, plays from the next night. */
export function returnPlayer(g: Game, id: string) {
  const p = find(g, id)
  if (!p) return
  if (p.gone) {
    const used = new Set(active(g).map((q) => q.color))
    if (used.has(p.color)) { p.color = 0; while (used.has(p.color)) p.color++ }
  }
  p.gone = false
  p.connected = true
  p.input = null
  p.voice = 0
  p.ack = 0
  p.used = true
  g.roomVersion++
}

// ---- Nights ----

export function startMatch(g: Game) {
  g.players = active(g)
  for (const p of g.players) p.money = 0
  g.night = 0
  startNight(g)
}

export function toLobby(g: Game) {
  g.players = active(g)
  g.phase = 'lobby'
  g.night = 0
  g.reveal = null
  g.loot = []
  g.sack = []
  g.meter = 0
  g.giant = newGiant()
  g.doors = closedDoors(false)
  g.players.forEach((p, i) => { resetForNight(p, i); p.money = 0 })
  g.lootVersion++
  g.roomVersion++
}

function resetForNight(p: Player, i: number) {
  Object.assign(p, spawnSpot(i), {
    status: 'free', yaw: Math.PI / 2, crouch: false, moving: 0, kx: 0, kz: 0, pockets: Array(C.pockets).fill(null), held: null,
    lastSack: 0, shoveCd: 0, cagedAt: 0, holdKey: '', holdT: 0, target: null, used: true,
  })
}

export function startNight(g: Game) {
  g.night++
  g.phase = 'night'
  g.reveal = null
  g.time = C.nightLength
  // Someone who left last night must not be paid again, or keep loot numbers that now mean other items.
  for (const p of g.players) if (p.gone) Object.assign(p, { status: 'spectator', pockets: Array(C.pockets).fill(null), held: null, target: null })
  const crew = active(g)
  g.crew = crew.length
  crew.forEach(resetForNight)
  g.quota = C.quotaPerPlayer[g.night - 1] * g.crew
  g.noiseMul = 1 - ((1 - C.noiseFactorAt10) * Math.max(0, g.crew - 2)) / 8
  g.meter = 0
  g.quiet = 0
  g.doors = closedDoors(g.crew >= C.extraRoomsAt)
  g.giant = newGiant()
  g.sack = []
  g.fx = [{ k: 'night', x: 0, z: 0 }]
  spawnLoot(g)
  g.lootVersion++
  g.roomVersion++
}

function spawnLoot(g: Game) {
  g.loot = []
  const rooms = HOUSE.rooms.filter((r) => r.loot && (!r.extra || g.doors.extra))
  const bag = rooms.flatMap((r) => Array(r.loot).fill(r))
  const between = ([a, b]: number[]) => Math.round((a + g.rng() * (b - a)) / 5) * 5
  const put = (kind: LootKind, big: boolean, value: number) => {
    const room = bag[Math.floor(g.rng() * bag.length)]
    g.loot.push({ id: g.loot.length, kind, big, value, at: 'floor', by: [], ...randomSpot(room, g.rng, g.doors.extra) })
  }
  let small = 0, total = 0
  while (small < g.quota * C.smallLootOfQuota) {
    const v = between(C.smallValue)
    put(v < 32 ? 'coin' : v < 48 ? 'spoon' : 'ring', false, v)
    small += v
  }
  total = small
  while (total < g.quota * C.totalLootOfQuota) {
    const v = between(C.bigValue)
    put(v < 225 ? 'painting' : 'harp', true, v)
    total += v
  }
}

function checkNightOver(g: Game) {
  if (g.phase === 'night' && (g.time <= 0 || free(g).length === 0)) endNight(g)
}

function endNight(g: Game) {
  const sack = sackValue(g)
  const out = g.players.filter((p) => p.status === 'escaped')
  const success = sack >= g.quota && out.length > 0
  const share = success ? Math.floor(sack / out.length) : 0
  const last = !success || g.night >= C.nights
  // The final standings also list players who missed the night but still have money.
  const rows = g.players.filter((p) => p.status !== 'spectator' || (last && p.money > 0)).map((p): RevealRow => {
    const status = p.status === 'escaped' ? 'escaped' : p.status === 'spectator' ? 'away' : 'caged'
    const pockets = p.pockets.filter((id) => id !== null).map((id) => ({ kind: g.loot[id].kind, value: g.loot[id].value }))
    const earned = success && status === 'escaped' ? share + pockets.reduce((n, l) => n + l.value, 0) : 0
    p.money += earned
    return { id: p.id, name: p.name, color: p.color, status, pockets, earned, money: p.money }
  })
  g.reveal = { success, sack, quota: g.quota, share, rows, last }
  g.phase = last ? 'end' : 'reveal'
  g.revealT = C.revealLength
  g.roomVersion++
}

// ---- Noise ----

export function noise(g: Game, amount: number, at: Vec) {
  if (g.phase !== 'night' || amount <= 0) return
  g.lastNoise = { x: at.x, z: at.z }
  if (g.giant.st === 'awake') {
    // A new noise redirects a searching giant, but not one with a burglar in sight.
    if (!g.giant.chase) { g.giant.goal = { x: at.x, z: at.z }; g.giant.search = 0 }
    return
  }
  if (g.giant.st !== 'asleep') return
  g.quiet = 0
  g.meter = Math.min(100, g.meter + amount * g.noiseMul)
}

const emit = (g: Game, k: string, at: Vec, id?: string) => g.fx.push({ k, x: at.x, z: at.z, id })

// ---- Loot handling ----

function layDown(g: Game, l: Loot, at: Vec, spread = 0) {
  const a = g.rng() * Math.PI * 2
  const p = moveBody(at, Math.cos(a) * spread, Math.sin(a) * spread, true, g.doors)
  l.x = p.x
  l.z = p.z
  l.at = 'floor'
  l.by = []
  g.lootVersion++
}

function releaseHeld(g: Game, p: Player, loud = true) {
  const l = lootById(g, p.held)
  p.held = null
  if (!l) return
  if (!l.big) {
    layDown(g, l, p, 0.5)
    if (loud) { noise(g, C.noise.dropSmall, p); emit(g, 'drop', p) }
    return
  }
  const lifted = l.by.length === 2
  for (const id of l.by) { const q = find(g, id); if (q) q.held = null }
  l.by = []
  l.at = 'floor'
  g.lootVersion++
  if (lifted && loud) { noise(g, C.noise.dropBig, l); emit(g, 'crash', l) }
}

function dropEverything(g: Game, p: Player) {
  releaseHeld(g, p)
  p.pockets.forEach((id, i) => {
    const l = lootById(g, id)
    if (l) layDown(g, l, p, 1)
    p.pockets[i] = null
  })
}

const pocketTap = (g: Game, p: Player, slot: number) => {
  const inSlot = p.pockets[slot]
  const held = lootById(g, p.held)
  if (inSlot === null && held && !held.big) {
    held.at = 'pocket'
    held.by = [p.id]
    p.pockets[slot] = held.id
    p.held = null
    g.lootVersion++
  } else if (inSlot !== null && p.held === null) {
    const l = g.loot[inSlot]
    l.at = 'held'
    l.by = [p.id]
    p.held = l.id
    p.pockets[slot] = null
    g.lootVersion++
  }
}

// ---- What the context button would do ----

const facing = (p: Player, to: Vec) => {
  const d = dist(p, to)
  if (d < 0.01) return 1
  return ((to.x - p.x) * Math.sin(p.yaw) + (to.z - p.z) * Math.cos(p.yaw)) / d
}

export const names: Record<LootKind, string> = { coin: 'coin', ring: 'ring', spoon: 'spoon', painting: 'painting', harp: 'golden harp' }

export function targetFor(g: Game, p: Player): Target | null {
  if (g.phase !== 'night') return null
  if (p.status === 'caged') return { act: 'rattle', id: 0, label: 'Rattle bars', hold: 0 }
  if (p.status !== 'free') return null
  const held = lootById(g, p.held)
  let best: Target | null = null
  let bestScore = Infinity
  const consider = (at: Vec, reach: number, t: Target, bias = 0, inSight = false) => {
    const d = dist(p, at)
    const f = facing(p, at)
    if (d > reach || (f < 0.35 && d > 0.7)) return
    const score = d + (1 - f) * 2 + bias
    if (score < bestScore && (!inSight || lineOfSight(p, at, g.doors))) { bestScore = score; best = t }
  }
  const stashFrom = held?.big ? C.sackReach + 1 : C.sackReach
  if (held && !(held.big && held.by.length < 2)) consider(HOUSE.sack, stashFrom, { act: 'stash', id: 0, label: `Put in sack $${held.value}`, hold: 0 }, -1)
  if (held?.big) return best ?? { act: 'drop', id: held.id, label: held.by.length < 2 ? 'Let go (need a friend)' : 'Drop', hold: 0 }

  consider(HOUSE.window, 2.2, { act: 'escape', id: 0, label: 'Escape', hold: C.holdEscape })
  if (g.players.some((q) => q.status === 'caged' && !q.gone)) consider(nearest(p, HOUSE.cage), 1.8, { act: 'free', id: 0, label: 'Free friend', hold: C.holdFree }, -1, true)
  for (const d of HOUSE.doors) {
    if (d.extra && !g.doors.extra) continue
    const open = g.doors.open[d.id]
    // An open door only offers to close from its hinge side, so doorways stay easy to walk through.
    const mid = open ? hinge(d) : nearest(p, d)
    consider(mid, open ? 1.3 : 1.6, { act: open ? 'close' : 'open', id: d.id, label: open ? 'Close door' : 'Open door', hold: 0 }, open ? 0.6 : 0)
  }
  if (!held) {
    for (const l of g.loot) {
      if (l.at !== 'floor' && !(l.big && l.at === 'held' && l.by.length === 1)) continue
      consider(l, l.big ? C.reach + 0.5 : C.reach, { act: 'grab', id: l.id, label: `${l.big ? 'Lift' : 'Grab'} ${names[l.kind]} $${l.value}`, hold: 0 }, 0, true)
    }
    if (g.sack.some((id) => !g.loot[id].big)) consider(HOUSE.sack, C.sackReach, { act: 'take', id: 0, label: 'Take from sack', hold: C.holdTake })
    if (p.shoveCd <= 0) for (const q of g.players) if (q !== p && q.status === 'free' && !q.gone) consider(q, 1.6, { act: 'shove', id: q.id, label: `Shove ${q.name}`, hold: 0 }, 0.4, true)
  }
  return best ?? (held ? { act: 'drop', id: held.id, label: 'Drop', hold: 0 } : null)
}

export const hinge = (d: { x0: number; z0: number; axis: 'x' | 'z' }): Vec => (d.axis === 'x' ? { x: d.x0 + 0.3, z: d.z0 + 0.12 } : { x: d.x0 + 0.12, z: d.z0 + 0.3 })

function perform(g: Game, p: Player, t: Target) {
  switch (t.act) {
    case 'grab': {
      const l = g.loot[t.id as number]
      l.at = 'held'
      l.by = [...l.by, p.id]
      p.held = l.id
      g.lootVersion++
      emit(g, l.big ? 'lift' : 'grab', p, p.id)
      break
    }
    case 'drop':
      releaseHeld(g, p)
      break
    case 'stash': {
      const l = g.loot[p.held!]
      for (const id of l.by) { const q = find(g, id); if (q) q.held = null }
      l.at = 'sack'
      l.by = []
      g.sack.push(l.id)
      g.lootVersion++
      emit(g, 'stash', HOUSE.sack, p.id)
      break
    }
    case 'take': {
      const i = g.sack.findLastIndex((id) => !g.loot[id].big)
      const [id] = g.sack.splice(i, 1)
      g.loot[id].at = 'held'
      g.loot[id].by = [p.id]
      p.held = id
      g.lootVersion++
      break
    }
    case 'open':
    case 'close': {
      const d = HOUSE.doors[t.id as number]
      g.doors.open[d.id] = t.act === 'open'
      if (!p.crouch) noise(g, C.noise.door, p)
      emit(g, p.crouch ? 'softdoor' : 'door', nearest(p, d))
      break
    }
    case 'shove': {
      const q = find(g, t.id as string)!
      const d = Math.max(0.1, dist(p, q))
      q.kx = ((q.x - p.x) / d) * C.shovePush
      q.kz = ((q.z - p.z) / d) * C.shovePush
      releaseHeld(g, q)
      const full = q.pockets.flatMap((id, i) => (id === null ? [] : [i]))
      if (full.length) {
        const slot = full[Math.floor(g.rng() * full.length)]
        layDown(g, g.loot[q.pockets[slot]!], q, 0.8)
        q.pockets[slot] = null
      }
      p.shoveCd = C.shoveCooldown
      noise(g, C.noise.shove, p)
      emit(g, 'shove', q, q.id)
      break
    }
    case 'escape':
      releaseHeld(g, p)
      p.status = 'escaped'
      p.moving = 0
      g.roomVersion++
      emit(g, 'escape', p, p.id)
      break
    case 'free': {
      const q = g.players.filter((o) => o.status === 'caged' && !o.gone).sort((a, b) => a.cagedAt - b.cagedAt)[0]
      const i = g.players.indexOf(q)
      q.status = 'free'
      Object.assign(q, moveBody({ x: 37.4 - (i % 3) * 0.8, z: 5.8 }, 0, 0, false, g.doors))
      q.used = true
      g.roomVersion++
      emit(g, 'freed', q, q.id)
      break
    }
  }
}

// ---- Burglars ----

export function speedOf(p: { crouch: boolean }, stick: number, held: Loot | undefined, low: boolean): number {
  if (stick < 0.1) return 0
  if (held?.big) return held.by.length < 2 ? 0 : C.carryBig
  if (p.crouch || low) return C.crouch
  return stick >= C.runStick ? C.run : C.walk
}

/** One movement step. The phone runs this same function to predict its own burglar. */
export function walk(p: Vec & { crouch: boolean }, input: Pick<Input, 'mx' | 'mz' | 'crouch'>, held: Loot | undefined, doors: Doors, dt: number): Vec & { speed: number } {
  const stick = Math.min(1, Math.hypot(input.mx, input.mz))
  const speed = speedOf({ crouch: input.crouch }, stick, held, underCover(p))
  if (!speed) return { x: p.x, z: p.z, speed: 0 }
  const k = (speed * dt) / Math.hypot(input.mx, input.mz)
  return { ...moveBody(p, input.mx * k, input.mz * k, input.crouch, doors), speed }
}

function stepPlayer(g: Game, p: Player, dt: number) {
  p.shoveCd = Math.max(0, p.shoveCd - dt)
  if (p.status === 'free' && (p.kx || p.kz)) {
    Object.assign(p, moveBody(p, p.kx * dt, p.kz * dt, p.crouch, g.doors))
    p.kx *= 0.7
    p.kz *= 0.7
    if (Math.hypot(p.kx, p.kz) < 0.3) p.kx = p.kz = 0
  }
  const input = p.input
  if (!input) { p.moving = 0; p.target = null; return }
  p.input = null
  p.ack = input.seq
  p.yaw = input.yaw
  if (p.status === 'free') {
    const to = walk(p, input, lootById(g, p.held), g.doors, dt)
    p.x = to.x
    p.z = to.z
    p.crouch = input.crouch || underCover(p)
    p.moving = to.speed >= C.run ? 2 : to.speed ? 1 : 0
    if (p.moving === 2) noise(g, C.noise.run * dt, p)
  } else p.moving = 0
  if (g.phase !== 'night') return

  if (p.voice > C.voiceFloor && (p.status === 'free' || p.status === 'caged')) noise(g, C.noise.voice * p.voice * dt, p)
  if (p.status === 'free' && input.pocket >= 0) pocketTap(g, p, input.pocket)

  const t = (p.target = targetFor(g, p))
  const pressed = input.use && !p.used
  p.used = input.use
  if (!t) { p.holdT = 0; return }
  const key = `${t.act}:${t.id}`
  if (t.act === 'rattle') {
    if (input.use) {
      noise(g, C.noise.rattle * dt, p)
      if (Math.floor(g.clock * 4) !== Math.floor((g.clock - dt) * 4)) emit(g, 'rattle', p)
    }
    return
  }
  if (t.hold) {
    if (pressed) { p.holdKey = key; p.holdT = 0 }
    if (!input.use || p.holdKey !== key || p.moving) { p.holdT = 0; if (p.moving) p.holdKey = ''; return }
    p.holdT += dt
    if (t.act === 'free') {
      noise(g, C.noise.free * dt, p)
      if (Math.floor(p.holdT * 2) !== Math.floor((p.holdT - dt) * 2)) emit(g, 'rattle', p)
    }
    if (p.holdT >= t.hold) { p.holdT = 0; p.holdKey = ''; perform(g, p, t); p.target = targetFor(g, p) }
    return
  }
  p.holdT = 0
  if (pressed) { perform(g, p, t); p.target = targetFor(g, p) }
}

function stepCarried(g: Game) {
  for (const l of g.loot) {
    if (l.at !== 'held') continue
    const [a, b] = l.by.map((id) => find(g, id)!)
    if (!l.big) { l.x = a.x; l.z = a.z; continue }
    if (!b) continue
    if (dist(a, b) > C.carryBreak) { releaseHeld(g, a); continue }
    l.x = (a.x + b.x) / 2
    l.z = (a.z + b.z) / 2
  }
}

// ---- The giant ----

const sees = (g: Game, p: Player) => {
  const t = g.giant
  if (p.status !== 'free' || p.gone || (hidden(p) && p.crouch)) return false
  const d = dist(t, p)
  if (d > C.giantSight || !lineOfSight(t, p, g.doors)) return false
  return d < C.giantFeel || ((p.x - t.x) * Math.sin(t.yaw) + (p.z - t.z) * Math.cos(t.yaw)) / d > 0.4
}

function giantWalk(g: Game, to: Vec, dt: number): boolean {
  const t = g.giant
  t.repath -= dt
  const extra = g.doors.extra
  let next: Vec | undefined
  if (clearWalk(t, to, 'giant', extra)) {
    next = to
    t.path = []
  } else {
    if (t.repath <= 0 || !t.path.length) { t.path = findPath(t, to, 'giant', extra); t.repath = 0.6 }
    while (t.path.length > 1 && (dist(t, t.path[0]) < 0.3 || clearWalk(t, t.path[1], 'giant', extra))) t.path.shift()
    next = t.path[0]
  }
  if (!next) return true
  const d = dist(t, next)
  const step = C.giantSpeed * dt
  if (d > 0.05) {
    const want = Math.atan2(next.x - t.x, next.z - t.z)
    const turn = Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw))
    t.yaw += Math.sign(turn) * Math.min(Math.abs(turn), 7 * dt)
  }
  if (d <= step) { t.x = next.x; t.z = next.z; t.path.shift() } else {
    t.x += ((next.x - t.x) / d) * step
    t.z += ((next.z - t.z) / d) * step
  }
  for (const door of HOUSE.doors) {
    if (g.doors.open[door.id] || (door.extra && !extra)) continue
    if (dist(t, nearest(t, door)) < 1.2) { g.doors.open[door.id] = true; emit(g, 'door', t) }
  }
  return d <= step && !t.path.length
}

function stepGiant(g: Game, dt: number) {
  const t = g.giant
  if (t.st === 'asleep') {
    if (g.meter >= 100) { t.st = 'waking'; t.t = C.giantGetUp; emit(g, 'wake', t) }
    return
  }
  if (t.st === 'waking') {
    t.t -= dt
    if (t.t <= 0) Object.assign(t, { st: 'awake', t: C.giantHunt, goal: { ...g.lastNoise }, chase: null, search: 0, path: [], yaw: Math.atan2(g.lastNoise.x - t.x, g.lastNoise.z - t.z) })
    return
  }
  if (t.st === 'returning') {
    if (giantWalk(g, HOUSE.bedside, dt)) { t.st = 'asleep'; g.meter = C.meterAfterHunt; g.quiet = 0; t.path = []; emit(g, 'sleep', t) }
    return
  }
  t.t -= dt
  if (t.t <= 0) { t.st = 'returning'; t.chase = null; t.path = []; return }
  if (t.pause > 0) { t.pause -= dt; return }

  const inSight = free(g).filter((p) => sees(g, p)).sort((a, b) => dist(t, a) - dist(t, b))[0]
  if (inSight) {
    if (t.chase !== inSight.id) emit(g, 'spotted', t, inSight.id)
    t.chase = inSight.id
    t.goal = { x: inSight.x, z: inSight.z }
    t.search = 0
    if (dist(t, inSight) < C.giantGrab) { capture(g, inSight); return }
  } else t.chase = null

  if (!t.goal) t.goal = randomSpot(HOUSE.rooms.filter((r) => !r.extra || g.doors.extra)[Math.floor(g.rng() * (g.doors.extra ? 7 : 5))], g.rng, g.doors.extra)
  if (t.search > 0) {
    t.search -= dt
    t.yaw += Math.sin(t.t * 2.4) * 2.4 * dt
    if (t.search <= 0) t.goal = null
  } else if (giantWalk(g, t.goal, dt) && !inSight) t.search = C.giantSearch
}

export function capture(g: Game, p: Player) {
  dropEverything(g, p)
  p.status = 'caged'
  p.cagedAt = g.clock
  p.crouch = false
  p.kx = p.kz = 0
  p.holdT = 0
  emit(g, 'caught', p, p.id)
  const i = g.players.indexOf(p)
  p.x = HOUSE.cage.x0 + 0.9 + (i % 4) * 0.9
  p.z = HOUSE.cage.z0 + 1 + (Math.floor(i / 4) % 3) * 0.9
  Object.assign(g.giant, { pause: C.giantPause, chase: null, goal: null, path: [], search: 0 })
  g.roomVersion++
}

// ---- One tick ----

const seesSack = (g: Game, p: Player) =>
  p.status === 'free' && dist(p, HOUSE.sack) < C.sackSight && facing(p, HOUSE.sack) > 0.4 && lineOfSight(p, HOUSE.sack, g.doors)

export function step(g: Game, dt: number) {
  g.clock += dt
  for (const p of g.players) if (!p.gone) stepPlayer(g, p, dt)
  if (g.phase === 'reveal') {
    g.revealT -= dt
    if (g.revealT <= 0) startNight(g)
    return
  }
  if (g.phase !== 'night') return
  stepCarried(g)
  g.quiet += dt
  if (g.giant.st === 'asleep' && g.quiet > C.quietBeforeDrain) g.meter = Math.max(0, g.meter - C.drain * dt)
  stepGiant(g, dt)
  for (const p of g.players) if (seesSack(g, p)) p.lastSack = sackValue(g)
  g.time -= dt
  checkNightOver(g)
}

// ---- What each player is allowed to know ----

export interface SnapPlayer extends Vec { id: string; yaw: number; crouch: boolean; moving: number; status: Status; talk: number }
export interface Snap {
  t: number
  ack: number
  phase: Phase
  time: number
  meter: number
  giant: { x: number; z: number; yaw: number; st: GiantState; chasing: boolean }
  players: SnapPlayer[]
  me: { x: number; z: number; crouch: boolean; status: Status; pockets: ({ kind: LootKind; value: number } | null)[]; held: number | null; sack: number; target: Target | null; hold: number; pushed: boolean; shoveCd: number }
  doors: boolean[]
  fx: Fx[]
}
export interface SeenLoot extends Vec { id: number; kind: LootKind; big: boolean; by: string[] }
export interface RoomInfo {
  code: string
  you: string
  host: string
  phase: Phase
  night: number
  quota: number
  extra: boolean
  minPlayers: number
  voice: boolean
  players: { id: string; name: string; color: number; money: number; connected: boolean; status: Status }[]
  reveal: Reveal | null
}

const round = (n: number) => Math.round(n * 100) / 100

export function viewFor(g: Game, p: Player): Snap {
  return {
    t: round(g.clock),
    ack: p.ack,
    phase: g.phase,
    time: Math.max(0, Math.ceil(g.time)),
    meter: Math.round(g.meter),
    giant: { x: round(g.giant.x), z: round(g.giant.z), yaw: round(g.giant.yaw), st: g.giant.st, chasing: !!g.giant.chase },
    players: active(g).map((q) => ({ id: q.id, x: round(q.x), z: round(q.z), yaw: round(q.yaw), crouch: q.crouch, moving: q.moving, status: q.status, talk: round(q.voice) })),
    me: {
      x: p.x, z: p.z, crouch: p.crouch, status: p.status, held: p.held, sack: p.lastSack, target: p.target,
      pockets: p.pockets.map((id) => (id === null ? null : { kind: g.loot[id].kind, value: g.loot[id].value })),
      hold: p.target?.hold ? round(p.holdT / p.target.hold) : 0,
      pushed: !!(p.kx || p.kz), shoveCd: round(p.shoveCd),
    },
    doors: g.doors.open,
    fx: g.fx,
  }
}

/** Loot in the open. Pocketed and sacked items are simply not there. */
export const lootInView = (g: Game): SeenLoot[] =>
  g.loot.filter((l) => l.at === 'floor' || l.at === 'held').map((l) => ({ id: l.id, kind: l.kind, big: l.big, x: round(l.x), z: round(l.z), by: l.by }))
