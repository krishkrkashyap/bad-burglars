import { C } from './constants.ts'
import { dist, houseOf, mapFor, nearest, LAYOUTS, type Body, type House, type MapId, type Vec, type Walker } from './house.ts'

// The rules. No networking, no rendering, no clock: state in, state out.

export type Phase = 'lobby' | 'night' | 'reveal' | 'end'
export type Mode = 'computer' | 'turns'
export type Status = 'free' | 'caged' | 'eaten' | 'escaped' | 'spectator' | 'kid'
export type LootKind = 'coin' | 'ring' | 'spoon' | 'painting' | 'harp' | 'toy'
export type MapPick = MapId | 'auto'
export type TrapLevel = keyof typeof C.trap.level
export type TrapKind = 'snap' | 'honey' | 'box' | 'bell'
export type CatState = 'asleep' | 'waking' | 'hunting' | 'playing' | 'eating' | 'returning'
/** What the kid is up to, for the screen and the animation. */
export type KidAct = 'walking' | 'working' | 'looking' | 'chasing' | 'resting' | 'free' | 'mending'
export type Action = 'stash' | 'escape' | 'free' | 'grab' | 'take' | 'open' | 'close' | 'shove' | 'drop' | 'rattle' | 'prank' | 'enter' | 'exit' | 'disarm' | 'lift' | 'catch' | 'job' | 'poke' | 'locked' | 'throw' | 'scratch' | 'cup' | 'uncup' | 'check' | 'fuse' | 'mend'

/** pocket: a slot number, or one of the wheel codes below, or -1. */
export const WHEEL = { next: 10, prev: 11 }
export interface Input { seq: number; mx: number; mz: number; yaw: number; crouch: boolean; jump: boolean; use: boolean; pocket: number }
export interface Loot extends Vec { id: number; kind: LootKind; big: boolean; value: number; y: number; at: 'floor' | 'held' | 'pocket' | 'sack' | 'gone'; by: string[] }
export interface Trap extends Vec { id: number; kind: TrapKind; who: string | null }
export interface Chore extends Vec { id: number; label: string; need: number; done: number; prank: number }
/** A paper cup. who is the burglar underneath. */
export interface Cup extends Vec { id: number; y: number; who: string | null }
export type MissionKind = 'mess' | 'shove' | 'pockets' | 'holes' | 'rescue' | 'selfish' | 'last' | 'sneak' | 'toy' | 'big' | 'power' | 'cup'
/** A private goal for one night. seen remembers what already counted. */
export interface Mission { kind: MissionKind; text: string; need: number; done: number; who: string | null; seen: (string | number)[] }
export interface Fx extends Vec { k: string; id?: string }
export interface Target { act: Action; id: number | string; label: string; hold: number }

export interface Player extends Body {
  id: string
  name: string
  color: number
  connected: boolean
  gone: boolean
  status: Status
  money: number
  kidTurns: number
  yaw: number
  crouch: boolean
  moving: number // 0 still, 1 walking, 2 running
  kx: number // knock-back speed
  kz: number
  pockets: (number | null)[]
  held: number | null
  home: number | null // the pocket the held item came out of
  lastSack: number
  shoveCd: number
  voice: number
  cagedAt: number
  lock: number // seconds until the cage lock gives way
  shaking: boolean // scratching the cat's belly, or rattling the cage
  backIn: number // seconds left inside the cat
  hole: number | null
  holeCd: number
  stuck: number
  stuckBy: number | null // trap id
  slow: number
  grace: number
  cup: number | null
  movedAt: number
  outAt: number
  mercy: number
  mission: Mission | null
  input: Input | null
  used: boolean
  holdKey: string
  holdT: number
  ack: number
  target: Target | null
}

interface Mover extends Vec { yaw: number; path: Vec[]; repath: number }
export interface Kid extends Mover {
  player: string | null
  mode: 'jobs' | 'look' | 'chase'
  act: KidAct
  goal: Vec | null
  chase: string | null
  search: number
  pause: number
  ran: number
  tired: boolean
  job: number | null
  trapT: number
  hurry: boolean
  grabT: number
  bored: string | null
  boredT: number
  suspect: string | null // saw this one move under a cup
  mendT: number
  calm: number
}
export interface Cat extends Mover { st: CatState; t: number; prey: string | null; smell: number; lost: number; unseen: number; goal: Vec | null; toy: number | null; forgot: string | null }

export interface RevealRow { id: string; name: string; color: number; status: 'escaped' | 'caged' | 'away' | 'kid'; pockets: { kind: LootKind; value: number }[]; earned: number; money: number; mission: { text: string; done: boolean; paid: number } | null }
export interface Reveal { success: boolean; sack: number; quota: number; share: number; messes: number; bonus: number; jobsDone: number; jobs: number; rows: RevealRow[]; last: boolean; mode: Mode }

export interface Game {
  phase: Phase
  mode: Mode
  mapPick: MapPick
  trapLevel: TrapLevel
  house: House
  night: number
  nights: number
  time: number
  quota: number
  crew: number
  noiseMul: number
  meter: number // how close the cat is to waking
  quiet: number
  players: Player[]
  loot: Loot[]
  sack: number[]
  doors: boolean[] // which are open
  kid: Kid
  cat: Cat
  chores: Chore[]
  traps: Trap[]
  nextTrap: number
  pranked: boolean[]
  cups: Cup[]
  dark: number // seconds of darkness left
  fuse: number // seconds until the fuse can be pulled again
  fx: Fx[]
  reveal: Reveal | null
  revealT: number
  lootVersion: number
  roomVersion: number
  houseVersion: number
  rng: () => number
  clock: number
}

const newKid = (h: House): Kid => ({ ...h.kid, yaw: 0, path: [], repath: 0, player: null, mode: 'jobs', act: 'walking', goal: null, chase: null, search: 0, pause: 3, ran: 0, tired: false, job: null, trapT: 12, hurry: false, grabT: 0, bored: null, boredT: 0, suspect: null, mendT: 0, calm: 0 })
const newCat = (h: House): Cat => ({ ...h.basket, yaw: 0, path: [], repath: 0, st: 'asleep', t: 0, prey: null, smell: 0, lost: 0, unseen: 0, goal: null, toy: null, forgot: null })
const newDoors = (h: House) => h.doors.map((d) => d.startOpen)

export function createGame(rng: () => number = Math.random): Game {
  const house = houseOf('cottage')
  return {
    phase: 'lobby', mode: 'computer', mapPick: 'auto', trapLevel: 'normal', house, night: 0, nights: C.nights, time: 0, quota: 0, crew: 0, noiseMul: 1, meter: 0, quiet: 0,
    players: [], loot: [], sack: [], doors: newDoors(house), kid: newKid(house), cat: newCat(house), chores: [], traps: [], nextTrap: 1, pranked: house.pranks.map(() => false), cups: [], dark: 0, fuse: 0,
    fx: [], reveal: null, revealT: 0, lootVersion: 0, roomVersion: 0, houseVersion: 0, rng, clock: 0,
  }
}

export const active = (g: Game) => g.players.filter((p) => !p.gone)
const free = (g: Game) => g.players.filter((p) => p.status === 'free' && !p.gone)
const find = (g: Game, id: string | null) => g.players.find((p) => p.id === id)
const lootById = (g: Game, id: number | null) => (id === null ? undefined : g.loot[id])
/** Three levels of difficulty, spread over however many nights there are. */
const byNight = <T,>(g: Game, list: T[]): T => list[Math.min(list.length, Math.max(1, Math.ceil((g.night * list.length) / g.nights))) - 1]
export const sackValue = (g: Game) => g.sack.reduce((n, id) => n + g.loot[id].value, 0)
export const jobsLeft = (g: Game) => g.chores.filter((c) => c.done < c.need).length
const emit = (g: Game, k: string, at: Vec, id?: string) => g.fx.push({ k, x: at.x, z: at.z, id })

// ---- Joining and leaving ----

export function addPlayer(g: Game, id: string, name: string): Player {
  const used = new Set(active(g).map((p) => p.color))
  let color = 0
  while (used.has(color)) color++
  const p: Player = {
    id, name, color, connected: true, gone: false, status: g.phase === 'lobby' ? 'free' : 'spectator', money: 0, kidTurns: 0,
    ...spawnSpot(g, color), y: 0, vy: 0, yaw: Math.PI / 2, ...fresh(), voice: 0, input: null, ack: 0,
  }
  g.players.push(p)
  g.roomVersion++
  return p
}

const fresh = () => ({
  crouch: false, moving: 0, kx: 0, kz: 0, pockets: Array(C.pockets).fill(null) as (number | null)[], held: null, home: null, lastSack: 0, shoveCd: 0, cagedAt: 0, lock: 0, shaking: false, backIn: 0,
  hole: null, holeCd: 0, stuck: 0, stuckBy: null, slow: 1, grace: 0, cup: null, movedAt: 0, outAt: 0, mercy: 0, mission: null, used: true, holdKey: '', holdT: 0, target: null,
})

function spawnSpot(g: Game, i: number): Vec {
  return { x: g.house.spawn.x + ((i % 5) - 2) * 1.9, z: g.house.spawn.z + (i < 5 ? -1.1 : 1.1) }
}

/** Connection lost: a burglar freezes where they stand, and the computer takes over the kid. */
export function dropPlayer(g: Game, id: string) {
  const p = find(g, id)
  if (!p) return
  Object.assign(p, { connected: false, input: null, voice: 0, moving: 0, holdT: 0 })
  g.roomVersion++
}

/** Gone for good this night. An escaped burglar is still paid, and money is kept for a return. */
export function removePlayer(g: Game, id: string) {
  const p = find(g, id)
  if (!p) return
  if (p.stuckBy !== null) letGo(g, p)
  loseCup(g, p)
  if (p.status === 'free') dropEverything(g, p)
  Object.assign(p, { gone: true, connected: false, input: null, hole: null })
  if (p.status !== 'escaped') p.status = 'spectator'
  if (g.kid.player === id) g.kid.player = null
  if (g.phase === 'lobby') g.players = g.players.filter((q) => q !== p)
  g.roomVersion++
  if (g.phase === 'night') checkNightOver(g)
}

/** Back after a lost connection, or after being removed: then they play from the next night. */
export function returnPlayer(g: Game, id: string) {
  const p = find(g, id)
  if (!p) return
  if (p.gone) {
    const used = new Set(active(g).map((q) => q.color))
    if (used.has(p.color)) { p.color = 0; while (used.has(p.color)) p.color++ }
  }
  Object.assign(p, { gone: false, connected: true, input: null, voice: 0, ack: 0, used: true })
  g.roomVersion++
}

// ---- Nights ----

export function startMatch(g: Game) {
  g.players = active(g)
  for (const p of g.players) p.money = p.kidTurns = 0
  g.night = 0
  const n = g.players.length
  g.house = houseOf(g.mapPick === 'auto' ? mapFor(n) : g.mapPick)
  g.nights = g.mode === 'turns' ? (n === 2 ? 4 : n) : C.nights
  startNight(g)
}

export function toLobby(g: Game) {
  g.players = active(g)
  Object.assign(g, { phase: 'lobby', night: 0, reveal: null, loot: [], sack: [], meter: 0, kid: newKid(g.house), cat: newCat(g.house), chores: [], traps: [], pranked: g.house.pranks.map(() => false), cups: [], dark: 0, fuse: 0, doors: newDoors(g.house) })
  g.players.forEach((p, i) => { Object.assign(p, spawnSpot(g, i), { y: 0, vy: 0 }, fresh(), { status: 'free', money: 0, kidTurns: 0 }) })
  g.lootVersion++
  g.roomVersion++
  g.houseVersion++
}

export function startNight(g: Game) {
  g.night++
  g.phase = 'night'
  g.reveal = null
  g.time = Math.round(LAYOUTS[g.house.id].time * (g.nights > 5 ? C.shortNight : 1))
  // Someone who left last night must not be paid again, or keep loot numbers that now mean other items.
  for (const p of g.players) if (p.gone) Object.assign(p, fresh(), { status: 'spectator' })
  const here = active(g)
  here.forEach((p, i) => Object.assign(p, spawnSpot(g, i), { y: 0, vy: 0, yaw: Math.PI / 2 }, fresh(), { status: 'free' }))
  g.kid = newKid(g.house)
  g.cat = newCat(g.house)
  if (g.mode === 'turns' && here.length > 1) {
    // Whoever has been the kid least often goes next.
    const next = [...here].sort((a, b) => Number(b.connected) - Number(a.connected) || a.kidTurns - b.kidTurns)[0]
    next.kidTurns++
    next.status = 'kid'
    next.yaw = 0
    g.kid.player = next.id
    g.kid.trapT = 0
  }
  g.crew = here.filter((p) => p.status === 'free').length
  g.quota = byNight(g, C.quotaPerPlayer) * g.crew
  g.noiseMul = 1 - ((1 - C.noiseFactorAt10) * Math.max(0, g.crew - 2)) / 8
  g.meter = 0
  g.quiet = 0
  g.doors = newDoors(g.house)
  g.sack = []
  g.pranked = g.house.pranks.map(() => false)
  g.fx = [{ k: 'night', x: 0, z: 0 }]
  g.dark = g.fuse = 0
  spawnLoot(g)
  spawnChores(g)
  spawnCups(g)
  spawnMissions(g)
  g.traps = []
  for (let i = 0; i < trapCount(g, C.trap.atStart); i++) placeStartTrap(g)
  g.lootVersion++
  g.roomVersion++
  g.houseVersion++
}

/** Trap numbers grow with the house and the host's setting. */
const trapCount = (g: Game, list: number[]) => Math.round(byNight(g, list) * C.trap.level[g.trapLevel] * (g.house.rooms.length / 5))
const pick = <T,>(g: Game, list: T[]): T => list[Math.floor(g.rng() * list.length)]

function spawnLoot(g: Game) {
  g.loot = []
  const bag = g.house.rooms.flatMap((r) => Array<typeof r>(r.loot).fill(r))
  const tops = g.house.boxes.filter((b) => (b.kind === 'table' || b.kind === 'counter'))
  const between = ([a, b]: number[]) => Math.round((a + g.rng() * (b - a)) / 5) * 5
  const put = (kind: LootKind, big: boolean, value: number) => {
    const top = pick(g, tops)
    const high = !big && kind !== 'toy' && g.rng() < C.highLoot
    const at = high ? { x: top.x0 + 0.5 + g.rng() * (top.x1 - top.x0 - 1), z: top.z0 + 0.4 + g.rng() * (top.z1 - top.z0 - 0.8), y: top.y1 } : { ...g.house.randomSpot(pick(g, bag), g.rng), y: 0 }
    g.loot.push({ id: g.loot.length, kind, big, value, at: 'floor', by: [], ...at })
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
  const toys = byNight(g, C.toys) + Math.floor(g.crew / 4)
  for (let i = 0; i < toys; i++) put('toy', false, 0)
}

function spawnChores(g: Game) {
  const list = [...g.house.jobs]
  const want = byNight(g, LAYOUTS[g.house.id].chores)
  g.chores = []
  while (g.chores.length < want && list.length) {
    const [j] = list.splice(Math.floor(g.rng() * list.length), 1)
    g.chores.push({ id: g.chores.length, label: j.label, x: j.x, z: j.z, need: C.kid.work, done: 0, prank: -1 })
  }
}

function spawnCups(g: Game) {
  g.cups = []
  for (let tries = 0; g.cups.length < Math.round(g.house.rooms.length * C.cup.many) && tries < 200; tries++) {
    const at = g.house.randomSpot(pick(g, g.house.rooms), g.rng)
    if (g.cups.every((c) => dist(c, at) > 4) && dist(at, g.house.spawn) > 6) g.cups.push({ id: g.cups.length, ...at, y: 0, who: null })
  }
}

// ---- Secret missions ----

function spawnMissions(g: Game) {
  const crew = g.players.filter((p) => p.status === 'free')
  const deck: MissionKind[] = ['mess', 'pockets', 'holes', 'selfish', 'sneak', 'toy', 'power', 'cup', ...(crew.length > 1 ? ['shove', 'rescue', 'last', 'big'] as const : [])]
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(g.rng() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]] }
  crew.forEach((p, i) => {
    const kind = deck[i % deck.length]
    const friend = crew.length > 1 ? pick(g, crew.filter((q) => q !== p)) : null
    const [text, need] = ({
      mess: ['Make 3 messes', 3],
      shove: [`Shove ${friend?.name} twice`, 2],
      pockets: ['Escape with 3 full pockets', 3],
      holes: ['Hide in 4 different mouse holes', 4],
      rescue: ['Free a friend from the cage or a trap', 1],
      selfish: ['Put nothing in the sack yourself', 1],
      last: ['Be the last one out', 1],
      sneak: ['Take 2 things back out of the sack', 2],
      toy: ['Distract the cat with a toy', 1],
      big: ['Help put something big in the sack', 1],
      power: ['Cut the power', 1],
      cup: [`Sit under a cup near the kid for ${C.mission.cupFor} seconds`, C.mission.cupFor],
    } satisfies Record<MissionKind, [string, number]>)[kind]
    p.mission = { kind, text, need, done: kind === 'selfish' ? 1 : 0, who: kind === 'shove' ? friend!.id : null, seen: [] }
  })
}

/** Counts something towards a mission. The same thing never counts twice when it has a key. */
function credit(g: Game, p: Player | undefined, kind: MissionKind, amount = 1, key?: string | number) {
  const m = p?.mission
  if (!m || m.kind !== kind || g.phase !== 'night') return
  if (key !== undefined) { if (m.seen.includes(key)) return; m.seen.push(key) }
  m.done = Math.max(0, Math.min(m.need, m.done + amount))
}

const fullPockets = (g: Game, p: Player) => p.pockets.filter((id) => id !== null && g.loot[id].value > 0).length
function missionDone(g: Game, p: Player): boolean {
  const m = p.mission
  if (!m) return false
  if (m.kind === 'pockets') return fullPockets(g, p) >= m.need
  if (m.kind === 'last') return p.status === 'escaped' && g.players.every((q) => q === p || q.status !== 'escaped' || q.outAt < p.outAt)
  return m.done >= m.need
}

function checkNightOver(g: Game) {
  if (g.phase === 'night' && (g.time <= 0 || !g.players.some((p) => !p.gone && (p.status === 'free' || p.status === 'eaten')))) endNight(g)
}

function endNight(g: Game) {
  const sack = sackValue(g)
  const out = g.players.filter((p) => p.status === 'escaped')
  const success = sack >= g.quota && out.length > 0
  const share = success ? Math.floor(sack / out.length) : 0
  const messes = g.chores.filter((c) => c.prank >= 0 && c.done < c.need).length
  const bonus = success ? messes * C.messBonus : 0
  const jobsDone = g.chores.filter((c) => c.done >= c.need).length
  const caught = g.players.filter((p) => p.status === 'caged' || p.status === 'eaten' || p.status === 'free').length
  // With players taking turns every night is played. Against the computer a missed quota ends it.
  const last = g.night >= g.nights || (!success && g.mode === 'computer')
  // The final standings also list players who missed the night but still have money.
  const rows = g.players.filter((p) => p.status !== 'spectator' || (last && p.money > 0)).map((p): RevealRow => {
    const status = p.status === 'escaped' || p.status === 'kid' ? p.status : p.status === 'spectator' ? 'away' : 'caged'
    const pockets = p.pockets.filter((id): id is number => id !== null && g.loot[id].value > 0).map((id) => ({ kind: g.loot[id].kind, value: g.loot[id].value }))
    let earned = success && status === 'escaped' ? share + bonus + pockets.reduce((n, l) => n + l.value, 0) : 0
    // Mom's allowance: for work done, burglars caught, and a robbery that failed.
    if (status === 'kid') earned = Math.round((byNight(g, C.quotaPerPlayer) * (0.5 * (g.chores.length ? jobsDone / g.chores.length : 1) + 0.2 * Math.min(3, caught) + (success ? 0 : 0.5))) / 5) * 5
    const done = missionDone(g, p)
    const paid = success && status === 'escaped' && done ? byNight(g, C.mission.reward) : 0
    earned += paid
    const mission = p.mission && status !== 'away' ? { text: p.mission.text, done, paid } : null
    p.money += earned
    return { id: p.id, name: p.name, color: p.color, status, pockets, earned, money: p.money, mission }
  })
  g.reveal = { success, sack, quota: g.quota, share, messes, bonus, jobsDone, jobs: g.chores.length, rows, last, mode: g.mode }
  g.phase = last ? 'end' : 'reveal'
  g.revealT = C.revealLength
  g.roomVersion++
}

// ---- Noise ----

/** A sound: fills the cat's meter, and sends the computer kid to look when he is close enough to hear it. */
export function noise(g: Game, what: keyof typeof C.noise, at: Vec, scale = 1, loud = 1) {
  if (g.phase !== 'night' || scale <= 0) return
  const n = C.noise[what]
  if (g.cat.st === 'asleep') {
    g.quiet = 0
    g.meter = Math.min(100, g.meter + n.cat * scale * g.noiseMul)
  }
  const k = g.kid
  if (kidIsComputer(g) && k.mode !== 'chase' && k.pause <= 0 && k.calm <= 0 && dist(k, at) < n.kid * loud) {
    k.mode = 'look'
    k.goal = { x: at.x, z: at.z }
    k.search = 0
    k.hurry = n.kid > 20
  }
}

const kidIsComputer = (g: Game) => !find(g, g.kid.player)?.connected

// ---- Loot handling ----

function layDown(g: Game, l: Loot, at: Vec & { y: number }, spread = 0) {
  const a = g.rng() * Math.PI * 2
  const p = g.house.moveBody(at, Math.cos(a) * spread, Math.sin(a) * spread, true, g.doors)
  // Never through a wall, where nobody could pick it up.
  const to = g.house.lineOfSight(at, p, g.doors) ? p : at
  Object.assign(l, { x: to.x, z: to.z, y: g.house.groundAt(to, at.y), at: 'floor', by: [] })
  g.lootVersion++
}

function releaseHeld(g: Game, p: Player, loud = true) {
  const l = lootById(g, p.held)
  p.held = p.home = null
  if (!l) return
  if (!l.big) {
    layDown(g, l, p, 0.5)
    if (loud) { noise(g, 'dropSmall', p); emit(g, 'drop', p) }
    return
  }
  const lifted = l.by.length === 2
  for (const id of l.by) { const q = find(g, id); if (q) q.held = null }
  l.by = []
  l.at = 'floor'
  g.lootVersion++
  if (lifted && loud) { noise(g, 'dropBig', l); emit(g, 'crash', l) }
}

function dropEverything(g: Game, p: Player) {
  releaseHeld(g, p)
  p.pockets.forEach((id, i) => {
    const l = lootById(g, id)
    if (l) layDown(g, l, p, 1)
    p.pockets[i] = null
  })
}

/** Slot buttons store what is in the hand, or swap it for what is in the slot. The wheel steps through what is already pocketed. */
function pocketTap(g: Game, p: Player, code: number) {
  const held = lootById(g, p.held)
  if (held?.big) return
  const into = (slot: number) => { held!.at = 'pocket'; held!.by = [p.id]; p.pockets[slot] = held!.id; p.held = null; p.home = null }
  const outOf = (slot: number) => { const l = g.loot[p.pockets[slot]!]; l.at = 'held'; l.by = [p.id]; p.held = l.id; p.pockets[slot] = null; p.home = slot }
  g.lootVersion++
  if (code < C.pockets) {
    const other = p.pockets[code]
    if (held) into(code)
    if (other !== null) { p.pockets[code] = other; outOf(code); if (held) { p.pockets[code] = held.id; p.home = null } }
    return
  }
  // Something just picked up has no pocket yet. Storing it is what 1, 2 and 3 are for.
  if (held && p.home === null) return emit(g, 'nope', p, p.id)
  const from = p.home
  if (held && from !== null) into(from)
  // One full round goes through every pocket and ends with empty hands.
  const step = code === WHEEL.next ? 1 : -1
  for (let i = from === null ? (step > 0 ? 0 : C.pockets - 1) : from + step; i >= 0 && i < C.pockets; i += step) if (p.pockets[i] !== null) return outOf(i)
}

// ---- Traps ----

export const TRAPS: TrapKind[] = ['snap', 'honey', 'box', 'bell']
export const trapNames: Record<TrapKind, string> = { snap: 'mousetrap', honey: 'honey', box: 'box trap', bell: 'bell' }

function addTrap(g: Game, kind: TrapKind, at: Vec): boolean {
  if (!g.house.canStand(at, 'cat') || g.traps.some((t) => dist(t, at) < 2.2) || dist(at, g.house.sack) < 3 || dist(at, g.house.window) < 3 || dist(at, g.house.spawn) < 5 || g.house.holes.some((h) => dist(h, at) < 1.6)) return false
  const most = trapCount(g, C.trap.most)
  if (g.traps.length >= most) {
    const old = g.traps.findIndex((t) => t.who === null)
    if (old < 0) return false
    g.traps.splice(old, 1)
  }
  g.traps.push({ id: g.nextTrap++, kind, x: at.x, z: at.z, who: null })
  g.houseVersion++
  return true
}

function placeStartTrap(g: Game) {
  for (let i = 0; i < 20; i++) if (addTrap(g, pick(g, TRAPS), g.house.randomSpot(pick(g, g.house.rooms.filter((r) => r.kind !== 'exit')), g.rng))) return
}

const removeTrap = (g: Game, id: number) => {
  g.traps = g.traps.filter((t) => t.id !== id)
  g.houseVersion++
}

function letGo(g: Game, p: Player) {
  if (p.stuckBy !== null) removeTrap(g, p.stuckBy)
  p.stuck = 0
  p.stuckBy = null
  p.grace = C.trap.grace
}

function stepTraps(g: Game, p: Player) {
  p.slow = 1
  if (p.status !== 'free' || p.hole !== null || p.stuckBy !== null || p.y > C.trap.clear) return
  for (const t of g.traps) {
    if (t.who) continue
    const d = dist(p, t)
    if (t.kind === 'honey') {
      if (d < C.trap.honeyReach) p.slow = C.trap.honeySlow
    } else if (p.grace > 0) continue
    else if (t.kind === 'bell' && d < C.trap.bellReach) {
      noise(g, 'bell', t)
      emit(g, 'bell', t, p.id)
      removeTrap(g, t.id)
      p.grace = 1
      return
    } else if ((t.kind === 'snap' && d < C.trap.snapReach) || (t.kind === 'box' && d < C.trap.boxReach)) {
      t.who = p.id
      p.stuckBy = t.id
      p.stuck = t.kind === 'snap' ? C.trap.snapHold : C.trap.boxHold
      if (t.kind === 'box') { p.x = t.x; p.z = t.z }
      p.moving = p.kx = p.kz = 0
      p.holdT = 0
      releaseHeld(g, p, false)
      noise(g, 'snap', t)
      emit(g, t.kind, t, p.id)
      g.houseVersion++
      return
    }
  }
}

// ---- What the context button would do ----

const facing = (p: Vec & { yaw: number }, to: Vec) => {
  const d = dist(p, to)
  if (d < 0.01) return 1
  return ((to.x - p.x) * Math.sin(p.yaw) + (to.z - p.z) * Math.cos(p.yaw)) / d
}

export const names: Record<LootKind, string> = { coin: 'coin', ring: 'ring', spoon: 'spoon', painting: 'painting', harp: 'golden harp', toy: 'cat toy' }
const openHoles = (g: Game) => g.house.holes.map((_, i) => i)

/** Finds the best thing within reach and in front. */
function chooser(g: Game, p: Vec & { yaw: number }) {
  let best: Target | null = null
  let bestScore = Infinity
  return {
    get best() { return best },
    consider(at: Vec, reach: number, t: Target, bias = 0, inSight = false) {
      const d = dist(p, at)
      const f = facing(p, at)
      if (d > reach || (f < 0.35 && d > 0.7)) return
      const score = d + (1 - f) * 2 + bias
      if (score < bestScore && (!inSight || g.house.lineOfSight(p, at, g.doors))) { bestScore = score; best = t }
    },
  }
}

function targetForKid(g: Game, p: Player): Target | null {
  const k = g.kid
  if (k.pause > 0) return null
  const c = chooser(g, { x: k.x, z: k.z, yaw: p.yaw })
  for (const q of g.players) if (q.cup === null && canCatch(g, q)) c.consider(q, C.kid.reachHigh, { act: 'catch', id: q.id, label: `Catch ${q.name}!`, hold: C.kid.grab }, -5, true)
  for (const j of g.chores) if (j.done < j.need) c.consider(j, 1.9, { act: 'job', id: j.id, label: j.label, hold: j.need })
  for (const o of g.cups) c.consider(o, 2.4, { act: 'check', id: o.id, label: 'Check the cup', hold: C.cup.check }, 0.2, true)
  if (g.dark > 0) c.consider(g.house.fuse, 2.6, { act: 'mend', id: 0, label: 'Mend the fuse', hold: C.power.mend }, -2)
  for (const i of openHoles(g)) c.consider(g.house.holes[i], 2.4, { act: 'poke', id: i, label: 'Poke the mouse hole', hold: C.kid.poke }, 1)
  return c.best
}

export function targetFor(g: Game, p: Player): Target | null {
  if (g.phase !== 'night') return null
  if (p.status === 'kid') return targetForKid(g, p)
  if (p.status === 'caged') return { act: 'rattle', id: 0, label: 'Rattle the lock', hold: 0 }
  if (p.status === 'eaten') return { act: 'scratch', id: 0, label: 'Scratch its belly!', hold: 0 }
  if (p.status !== 'free' || p.stuckBy !== null) return null
  if (p.hole !== null) return { act: 'exit', id: p.hole, label: 'Come out', hold: 0 }
  if (p.cup !== null) return { act: 'uncup', id: p.cup, label: 'Throw off the cup', hold: 0 }
  const held = lootById(g, p.held)
  const c = chooser(g, p)
  const level = (y: number) => Math.abs(y - p.y) < C.reachUp
  const onFloor = level(0)
  const stashFrom = held?.big ? C.sackReach + 1 : C.sackReach
  // With the cat about, a toy in the hand is for throwing.
  const catNear = g.cat.st === 'hunting' || g.cat.st === 'waking'
  if (held?.kind === 'toy' && catNear && dist(p, g.cat) < C.cat.hearsToy) return { act: 'throw', id: held.id, label: 'Throw the toy!', hold: 0 }
  if (onFloor && held && held.kind !== 'toy' && !(held.big && held.by.length < 2)) c.consider(g.house.sack, stashFrom, { act: 'stash', id: 0, label: `Put in sack $${held.value}`, hold: 0 }, -1)
  if (held?.big) return c.best ?? { act: 'drop', id: held.id, label: held.by.length < 2 ? 'Let go (need a friend)' : 'Drop', hold: 0 }

  if (onFloor) {
    const open = g.time <= C.windowOpens || sackValue(g) >= g.quota
    c.consider(g.house.window, 2.2, open ? { act: 'escape', id: 0, label: 'Escape', hold: C.holdEscape } : { act: 'locked', id: 0, label: 'Fill the sack first', hold: 0 })
    if (g.players.some((q) => q.status === 'caged' && !q.gone)) c.consider(nearest(p, g.house.cage), 1.8, { act: 'free', id: 0, label: 'Free friend', hold: C.holdFree }, -1, true)
    for (const d of g.house.doors) {
      const open = g.doors[d.id]
      // An open door only offers to close from its hinge side, so doorways stay easy to walk through.
      c.consider(open ? hinge(d) : nearest(p, d), open ? 1.3 : 1.6, { act: open ? 'close' : 'open', id: d.id, label: open ? 'Close door' : 'Open door', hold: 0 }, open ? 0.6 : 0)
    }
    c.consider(g.house.fuse, 1.8, g.dark > 0 ? { act: 'locked', id: 1, label: 'The power is out', hold: 0 } : g.fuse > 0 ? { act: 'locked', id: 1, label: `Fuse too hot, ${Math.ceil(g.fuse)}s`, hold: 0 } : { act: 'fuse', id: 0, label: 'Cut the power', hold: C.power.hold }, 0.2)
    if (!held) for (const o of g.cups) if (!o.who) c.consider(o, 1.6, { act: 'cup', id: o.id, label: 'Hide under the cup', hold: 0 }, 0.3, true)
    for (const i of openHoles(g)) c.consider(g.house.holes[i], 1.5, { act: 'enter', id: i, label: 'Hide in the hole', hold: 0 })
    for (const t of g.traps) {
      const friend = t.who && t.who !== p.id ? find(g, t.who) : null
      if (friend) c.consider(t, 2, { act: 'lift', id: t.id, label: `Free ${friend.name}`, hold: C.holdLift }, -2, true)
      else if (!t.who && t.kind !== 'honey') c.consider(t, 1.9, { act: 'disarm', id: t.id, label: `Disarm the ${trapNames[t.kind]}`, hold: C.holdDisarm }, 0.3, true)
    }
  }
  g.house.pranks.forEach((k, i) => {
    if (g.pranked[i]) return
    if (level(k.y)) c.consider(k, 1.9, { act: 'prank', id: i, label: k.does, hold: 0 }, 0.2, true)
    // Too high to reach? Shake the furniture until it falls.
    else if (onFloor && k.y > 1) c.consider(k, 3.2, { act: 'prank', id: i, label: `Shake: ${k.does.toLowerCase()}`, hold: C.holdShake }, 1.2, true)
  })
  if (!held) {
    for (const l of g.loot) {
      if ((l.at !== 'floor' && !(l.big && l.at === 'held' && l.by.length === 1)) || !level(l.y)) continue
      c.consider(l, l.big ? C.reach + 0.5 : C.reach, { act: 'grab', id: l.id, label: l.kind === 'toy' ? 'Grab the cat toy' : `${l.big ? 'Lift' : 'Grab'} ${names[l.kind]} $${l.value}`, hold: 0 }, 0, true)
    }
    if (onFloor && g.sack.some((id) => !g.loot[id].big)) c.consider(g.house.sack, C.sackReach, { act: 'take', id: 0, label: 'Take from sack', hold: C.holdTake })
    if (p.shoveCd <= 0) for (const q of g.players) if (q !== p && q.status === 'free' && !q.gone && q.hole === null && level(q.y)) c.consider(q, 1.6, { act: 'shove', id: q.id, label: `Shove ${q.name}`, hold: 0 }, 0.4, true)
  }
  return c.best ?? (held ? { act: held.kind === 'toy' ? 'throw' : 'drop', id: held.id, label: held.kind === 'toy' ? 'Throw the toy' : 'Drop', hold: 0 } : null)
}

export const hinge = (d: { x0: number; z0: number; axis: 'x' | 'z' }): Vec => (d.axis === 'x' ? { x: d.x0 + 0.3, z: d.z0 + 0.12 } : { x: d.x0 + 0.12, z: d.z0 + 0.3 })

function freeFromCage(g: Game, q: Player) {
  const i = g.players.indexOf(q)
  Object.assign(q, g.house.moveBody({ x: g.house.cageOut.x + (i % 2) * 0.8, z: g.house.cageOut.z + ((i % 3) - 1) * 0.8 }, 0, 0, false, g.doors), { status: 'free', y: 0, vy: 0, used: true, shaking: false, grace: C.trap.grace, mercy: C.kid.mercy })
  g.roomVersion++
  emit(g, 'freed', q, q.id)
}

function comeOut(g: Game, p: Player) {
  const h = g.house.holes[p.hole!]
  Object.assign(p, { hole: null, x: h.x, z: h.z + h.dz * 0.5, y: 0, vy: 0, holeCd: C.holeCooldown })
}

function perform(g: Game, p: Player, t: Target) {
  switch (t.act) {
    case 'grab': {
      const l = g.loot[t.id as number]
      l.at = 'held'
      l.by = [...l.by, p.id]
      p.held = l.id
      p.home = null
      g.lootVersion++
      emit(g, l.big ? 'lift' : 'grab', p, p.id)
      break
    }
    case 'drop':
      releaseHeld(g, p)
      break
    case 'throw':
      throwToy(g, p)
      break
    case 'stash': {
      const l = g.loot[p.held!]
      for (const id of l.by) {
        const q = find(g, id)
        if (!q) continue
        q.held = q.home = null
        credit(g, q, 'selfish', -1)
        if (l.big) credit(g, q, 'big')
      }
      l.at = 'sack'
      l.by = []
      g.sack.push(l.id)
      g.lootVersion++
      emit(g, 'stash', g.house.sack, p.id)
      break
    }
    case 'take': {
      const i = g.sack.findLastIndex((id) => !g.loot[id].big)
      const [id] = g.sack.splice(i, 1)
      g.loot[id].at = 'held'
      g.loot[id].by = [p.id]
      p.held = id
      p.home = null
      credit(g, p, 'sneak', 1, id)
      g.lootVersion++
      break
    }
    case 'open':
    case 'close': {
      const d = g.house.doors[t.id as number]
      g.doors[d.id] = t.act === 'open'
      if (!p.crouch) noise(g, 'door', p)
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
        const slot = pick(g, full)
        layDown(g, g.loot[q.pockets[slot]!], q, 0.8)
        q.pockets[slot] = null
      }
      loseCup(g, q)
      // If the target has left or is already out, anyone will do.
      if (p.mission?.who === q.id || ['spectator', 'escaped'].includes(find(g, p.mission?.who ?? null)?.status ?? 'spectator')) credit(g, p, 'shove')
      p.shoveCd = C.shoveCooldown
      noise(g, 'shove', p)
      emit(g, 'shove', q, q.id)
      break
    }
    case 'escape':
      releaseHeld(g, p)
      p.status = 'escaped'
      p.outAt = g.clock
      p.moving = 0
      g.roomVersion++
      emit(g, 'escape', p, p.id)
      break
    case 'free': {
      credit(g, p, 'rescue')
      freeFromCage(g, g.players.filter((o) => o.status === 'caged' && !o.gone).sort((a, b) => a.cagedAt - b.cagedAt)[0])
      break
    }
    case 'enter':
      Object.assign(p, { hole: t.id as number, x: g.house.holes[t.id as number].x, z: g.house.holes[t.id as number].z, y: 0, vy: 0, kx: 0, kz: 0, moving: 0, holeCd: C.holeCooldown, crouch: false })
      credit(g, p, 'holes', 1, p.hole!)
      emit(g, 'hole', p, p.id)
      break
    case 'exit':
      comeOut(g, p)
      emit(g, 'hole', p, p.id)
      break
    case 'disarm':
      removeTrap(g, t.id as number)
      emit(g, 'disarm', p, p.id)
      break
    case 'lift': {
      const trap = g.traps.find((o) => o.id === t.id)
      const q = find(g, trap?.who ?? null)
      if (q) { letGo(g, q); credit(g, p, 'rescue') }
      emit(g, 'freed', p, q?.id)
      break
    }
    case 'prank':
      makeMess(g, p, t.id as number)
      break
    case 'catch':
      capture(g, find(g, t.id as string)!)
      break
    case 'cup': {
      const o = g.cups.find((c) => c.id === t.id)!
      // Climbing in under his nose fools nobody.
      if (kidSees(g, p)) g.kid.suspect = p.id
      o.who = p.id
      Object.assign(p, { cup: o.id, x: o.x, z: o.z, crouch: true, movedAt: g.clock })
      emit(g, 'cup', p, p.id)
      break
    }
    case 'uncup':
      loseCup(g, p)
      emit(g, 'cup', p, p.id)
      break
    case 'check':
      liftCup(g, t.id as number)
      break
    case 'fuse':
      g.dark = C.power.out
      g.fuse = C.power.cool
      g.kid.mendT = 0
      credit(g, p, 'power')
      emit(g, 'dark', g.house.fuse, p.id)
      break
    case 'mend':
      lightsOn(g)
      break
    case 'poke': {
      // Everyone in there scrambles to some other hole and tumbles out.
      const others = openHoles(g).filter((i) => i !== t.id)
      for (const q of free(g)) if (q.hole === t.id) { q.hole = pick(g, others); comeOut(g, q); emit(g, 'poked', q, q.id) }
      emit(g, 'poke', g.house.holes[t.id as number])
      break
    }
  }
}

/** Out from under the cup. Crushed means nobody can use it again. */
function loseCup(g: Game, p: Player, crushed = false) {
  const o = g.cups.find((c) => c.id === p.cup)
  p.cup = null
  if (g.kid.suspect === p.id) g.kid.suspect = null
  if (!o) return
  o.who = null
  if (crushed) g.cups = g.cups.filter((c) => c !== o)
}

/** The kid looks under a cup. */
function liftCup(g: Game, id: number) {
  const o = g.cups.find((c) => c.id === id)
  if (!o) return
  const who = find(g, o.who)
  if (who) return capture(g, who)
  g.cups = g.cups.filter((c) => c !== o)
  emit(g, 'nocup', o)
}

function lightsOn(g: Game) {
  g.dark = 0
  emit(g, 'light', g.house.fuse)
}

/** Sitting still under a cup, and the kid did not see it happen. */
const disguised = (g: Game, p: Player) => p.cup !== null && g.clock - p.movedAt > C.cup.settle && g.kid.suspect !== p.id

/** A squeaky toy: the cat forgets who it was after. */
function throwToy(g: Game, p: Player) {
  const l = g.loot[p.held!]
  p.held = p.home = null
  let at: Vec = { x: p.x, z: p.z }
  for (let d = 0.5; d <= C.throwRange; d += 0.5) {
    const q = { x: p.x + Math.sin(p.yaw) * d, z: p.z + Math.cos(p.yaw) * d }
    // It flies over furniture, but not through walls, and lands where the cat can get at it.
    if (!g.house.inside(q) || !g.house.lineOfSight(p, q, g.doors)) break
    // Along a wall it bounces out to the nearest open spot beside its path.
    const land = [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dz]) => ({ x: q.x + dx, z: q.z + dz })).find((o) => g.house.canStand(o, 'cat') && g.house.lineOfSight(q, o, g.doors))
    if (land) at = land
  }
  Object.assign(l, { x: at.x, z: at.z, y: g.house.canStand(at, 'cat') ? 0 : g.house.groundAt(at, p.y), at: 'floor', by: [] })
  g.lootVersion++
  emit(g, 'toy', at, p.id)
  const c = g.cat
  if ((c.st === 'hunting' || c.st === 'waking') && dist(c, at) < C.cat.hearsToy) {
    Object.assign(c, { st: 'playing', t: C.cat.play, toy: l.id, forgot: c.prey ?? p.id, prey: null, smell: 0, goal: null, path: [] })
    credit(g, p, 'toy')
    emit(g, 'play', c, c.forgot ?? undefined)
  }
}

/** Mischief: one more chore for the kid, and a very interested cat. */
export function makeMess(g: Game, p: Player, i: number) {
  const k = g.house.pranks[i]
  g.pranked[i] = true
  credit(g, p, 'mess')
  g.chores.push({ id: g.chores.length, label: k.chore, x: k.mx, z: k.mz, need: C.kid.mess, done: 0, prank: i })
  g.houseVersion++
  emit(g, k.kind === 'plates' || k.kind === 'vase' ? 'smash' : k.kind === 'tea' || k.kind === 'milk' || k.kind === 'ink' || k.kind === 'soap' ? 'spill' : 'tumble', p, p.id)
  noise(g, 'prank', p)
  if (k.loud && g.cat.st !== 'hunting' && g.cat.st !== 'eating') wakeCat(g, p.id)
  else if (k.loud) { g.cat.prey = p.id; g.cat.smell = C.cat.smell }
}

// ---- Burglars ----

/** One step of a burglar's body. The phone runs this same function to predict its own movement. */
export function moveBurglar(p: Body, input: Pick<Input, 'mx' | 'mz' | 'crouch' | 'jump'>, held: { big: boolean; by: string[] } | undefined, mul: number, house: House, open: boolean[], dt: number): Body & { speed: number; low: boolean; hit: number } {
  const low = input.crouch || house.mustDuck(p)
  const body = { x: p.x, z: p.z, y: p.y, vy: p.vy }
  if (input.jump && !low && !held?.big && mul >= 1 && body.vy <= 0 && body.y <= house.groundAt(body, body.y) + 0.01) body.vy = C.jump
  const stick = Math.min(1, Math.hypot(input.mx, input.mz))
  let speed = 0
  if (stick >= 0.1) speed = held?.big ? (held.by.length < 2 ? 0 : C.carryBig) : low ? C.crouch : stick >= C.runStick ? C.run : C.walk
  speed *= mul
  if (speed) {
    const k = (speed * dt) / Math.hypot(input.mx, input.mz)
    Object.assign(body, house.moveBody(body, input.mx * k, input.mz * k, low, open))
  }
  const f = house.fall(body, low, dt)
  return { x: body.x, z: body.z, y: f.y, vy: f.vy, speed, low, hit: f.hit }
}

/** One step of the kid when a player steers him. */
export function moveGiant(p: Vec, input: Pick<Input, 'mx' | 'mz'>, tired: boolean, house: House, dt: number): Vec & { speed: number } {
  const stick = Math.min(1, Math.hypot(input.mx, input.mz))
  const speed = stick < 0.1 ? 0 : stick >= C.runStick && !tired ? C.kid.run : C.kid.walk
  if (!speed) return { x: p.x, z: p.z, speed: 0 }
  const k = (speed * dt) / Math.hypot(input.mx, input.mz)
  return { ...house.moveKid(p, input.mx * k, input.mz * k), speed }
}

/** How many are scratching or rattling together. */
const shakers = (g: Game, status: Status) => g.players.filter((p) => p.status === status && p.shaking && !p.gone).length

function stepPlayer(g: Game, p: Player, dt: number) {
  p.shoveCd = Math.max(0, p.shoveCd - dt)
  p.holeCd = Math.max(0, p.holeCd - dt)
  p.grace = Math.max(0, p.grace - dt)
  p.mercy = Math.max(0, p.mercy - dt)
  if (p.stuckBy !== null) { p.stuck -= dt; if (p.stuck <= 0) letGo(g, p) }
  if (p.status === 'eaten') {
    p.x = g.cat.x
    p.z = g.cat.z
    p.backIn -= dt * (1 + C.cat.scratch * shakers(g, 'eaten'))
    if (p.backIn <= 0) {
      Object.assign(p, spawnSpot(g, p.color % 10), { status: 'free', y: 0, vy: 0, grace: C.trap.grace, used: true, shaking: false })
      g.roomVersion++
      emit(g, 'back', p, p.id)
    }
  }
  if (p.status === 'caged' && g.phase === 'night') {
    p.lock -= dt * (1 + C.rattleHelps * shakers(g, 'caged'))
    if (p.lock <= 0) freeFromCage(g, p)
  }
  if (p.status === 'free' && p.stuckBy === null && (p.kx || p.kz)) {
    Object.assign(p, g.house.moveBody(p, p.kx * dt, p.kz * dt, p.crouch, g.doors))
    p.kx *= 0.7
    p.kz *= 0.7
    if (Math.hypot(p.kx, p.kz) < 0.3) p.kx = p.kz = 0
  }
  const input = p.input
  if (!input) {
    p.shaking = false
    p.moving = 0
    p.target = null
    if (p.status === 'free' && p.hole === null && (p.y > 0 || p.vy)) { const f = g.house.fall(p, p.crouch, dt); p.y = f.y; p.vy = f.vy }
    return
  }
  p.input = null
  p.ack = input.seq
  p.yaw = input.yaw
  if (p.status === 'kid') { stepKidPlayer(g, p, input, dt); return }
  p.moving = 0
  if (p.status === 'free' && p.hole === null) {
    const b = moveBurglar(p, p.cup !== null ? { ...input, crouch: true, jump: false } : input, lootById(g, p.held), p.stuckBy !== null ? 0 : p.slow, g.house, g.doors, dt)
    if (b.vy > 0 && p.vy <= 0) emit(g, 'jump', p, p.id)
    Object.assign(p, { x: b.x, z: b.z, y: b.y, vy: b.vy, crouch: b.low })
    p.moving = b.speed >= C.run ? 2 : b.speed ? 1 : 0
    if (p.moving || p.y > 0) p.movedAt = g.clock
    if (p.moving === 2 && b.y - g.house.groundAt(b, b.y) < 0.05) noise(g, 'run', p, dt)
    if (b.hit > C.jump * 0.7) { noise(g, 'land', p, b.hit / C.jump); emit(g, 'land', p, p.id) }
  } else if (p.hole !== null && input.jump && p.holeCd <= 0) {
    // Crawl through the walls to the next hole.
    const open = openHoles(g)
    p.hole = open[(open.indexOf(p.hole) + 1) % open.length]
    p.x = g.house.holes[p.hole].x
    p.z = g.house.holes[p.hole].z
    p.holeCd = C.holeCooldown
    credit(g, p, 'holes', 1, p.hole)
    emit(g, 'hole', p, p.id)
  }
  if (g.phase !== 'night') return
  if (p.voice > C.voiceFloor && (p.status === 'free' || p.status === 'caged')) noise(g, 'voice', p, p.voice * dt, p.voice)
  if (p.status === 'free' && p.hole === null && p.stuckBy === null && p.cup === null && (input.pocket >= WHEEL.next || (input.pocket >= 0 && input.pocket < C.pockets))) pocketTap(g, p, input.pocket)
  useButton(g, p, input, dt)
}

function useButton(g: Game, p: Player, input: Input, dt: number) {
  const t = (p.target = targetFor(g, p))
  const pressed = input.use && !p.used
  p.used = input.use
  p.shaking = input.use && (t?.act === 'rattle' || t?.act === 'scratch')
  if (!t) { p.holdT = 0; return }
  const key = `${t.act}:${t.id}`
  const beat = (now: number, perSecond: number) => Math.floor(now * perSecond) !== Math.floor((now - dt) * perSecond)
  if (t.act === 'rattle') {
    if (input.use) {
      noise(g, 'rattle', p, dt)
      if (beat(g.clock, 4)) emit(g, 'rattle', p)
    }
    return
  }
  if (t.act === 'scratch') {
    if (input.use && beat(g.clock, 3)) emit(g, 'scratch', g.cat)
    return
  }
  if (t.act === 'job') {
    // Work keeps its progress, so the kid can stop to catch someone and carry on later.
    const j = g.chores[t.id as number]
    if (!input.use || p.moving) return
    g.kid.act = 'working'
    g.kid.job = j.id
    work(g, j, dt)
    return
  }
  if (t.hold) {
    if (pressed) { p.holdKey = key; p.holdT = 0 }
    const still = !p.moving || t.act === 'catch'
    if (!input.use || p.holdKey !== key || !still) { p.holdT = 0; if (!still) p.holdKey = ''; return }
    p.holdT += dt
    if (t.act === 'free') {
      noise(g, 'free', p, dt)
      if (beat(p.holdT, 2)) emit(g, 'rattle', p)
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
    if (!l.big) { l.x = a.x; l.z = a.z; l.y = a.y; continue }
    if (!b) continue
    if (dist(a, b) > C.carryBreak) { releaseHeld(g, a); continue }
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    // Carried around a corner it stays at its last open spot, so it never ends up inside something.
    if (g.house.clearFloor(mid) && g.house.lineOfSight(a, mid, g.doors) && g.house.lineOfSight(b, mid, g.doors)) Object.assign(l, mid)
  }
}

// ---- Walking for the kid and the cat ----

function openDoorsNear(g: Game, at: Vec) {
  for (const d of g.house.doors) {
    if (g.doors[d.id] || dist(at, nearest(at, d)) > 1.2) continue
    g.doors[d.id] = true
    emit(g, 'door', at)
  }
}

const turnTo = (m: Mover, want: number, dt: number, rate = 7) => {
  const turn = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw))
  m.yaw += Math.sign(turn) * Math.min(Math.abs(turn), rate * dt)
}

/** Heads for a spot, around furniture and through doors. True on arrival. */
function goTo(g: Game, m: Mover, to: Vec, who: Walker, speed: number, dt: number): boolean {
  m.repath -= dt
  let next: Vec | undefined
  if (g.house.clearWalk(m, to, who, g.doors)) {
    next = to
    m.path = []
  } else {
    if (m.repath <= 0 || !m.path.length) { m.path = g.house.findPath(m, to, who, g.doors); m.repath = 0.5 }
    while (m.path.length > 1 && (dist(m, m.path[0]) < 0.3 || g.house.clearWalk(m, m.path[1], who, g.doors))) m.path.shift()
    next = m.path[0]
  }
  if (!next) return true
  const d = dist(m, next)
  const stride = speed * dt
  if (d > 0.05) turnTo(m, Math.atan2(next.x - m.x, next.z - m.z), dt, 8)
  if (d <= stride) { m.x = next.x; m.z = next.z; m.path.shift() } else {
    m.x += ((next.x - m.x) / d) * stride
    m.z += ((next.z - m.z) / d) * stride
  }
  if (who === 'kid') openDoorsNear(g, m)
  return d <= stride && !m.path.length
}

// ---- The kid ----

/** In the open, not in a hole and not under furniture. */
const inTheOpen = (g: Game, p: Player) => p.status === 'free' && !p.gone && p.hole === null && !(g.house.hidden(p) && p.crouch) && !disguised(g, p)
export const kidReach = (house: House, p: Body) => (p.y > 0.9 ? C.kid.reachHigh : house.underTable(p) ? C.kid.reachUnder : C.kid.reach)
function canCatch(g: Game, p: Player): boolean {
  return inTheOpen(g, p) && dist(g.kid, p) < kidReach(g.house, p)
}

function kidSees(g: Game, p: Player): boolean {
  const k = g.kid
  if (!inTheOpen(g, p) || p.mercy > 0 || k.calm > 0) return false
  const d = dist(k, p)
  if (k.bored === p.id && k.boredT > g.clock && d > C.kid.feel) return false
  let range = k.act === 'working' ? C.kid.workSight : C.kid.sight
  if (k.mode === 'chase') range = C.kid.sight + 2
  if (p.crouch) range *= C.kid.crouchSight
  range *= byNight(g, C.kid.eyes) * (g.dark > 0 ? C.power.eyes : 1)
  if (d > range || !g.house.lineOfSight(k, p, g.doors)) return false
  return d < C.kid.feel || facing(k, p) > (k.act === 'working' ? 0.5 : 0.2)
}

function work(g: Game, j: Chore, dt: number) {
  j.done += dt
  if (j.done < j.need) return
  g.kid.job = null
  g.houseVersion++
  emit(g, jobsLeft(g) ? 'jobdone' : 'alldone', j)
}

function stepKidPlayer(g: Game, p: Player, input: Input, dt: number) {
  const k = g.kid
  k.trapT = Math.max(0, k.trapT - dt)
  k.pause = Math.max(0, k.pause - dt)
  if (k.pause <= 0) k.calm = Math.max(0, k.calm - dt)
  k.act = 'walking'
  k.chase = null
  const to = k.pause > 0 ? { x: k.x, z: k.z, speed: 0 } : moveGiant(k, input, k.tired, g.house, dt)
  k.x = p.x = to.x
  k.z = p.z = to.z
  k.yaw = input.yaw
  p.moving = to.speed === C.kid.run ? 2 : to.speed ? 1 : 0
  k.ran = p.moving === 2 ? k.ran + dt : Math.max(0, k.ran - dt * 1.4)
  if (k.ran >= C.kid.wind) k.tired = true
  else if (k.ran <= C.kid.wind * 0.4) k.tired = false
  openDoorsNear(g, k)
  if (g.phase !== 'night') return
  if (input.pocket >= 0 && input.pocket < TRAPS.length && k.trapT <= 0 && k.pause <= 0) {
    const at = { x: k.x + Math.sin(k.yaw) * 1.8, z: k.z + Math.cos(k.yaw) * 1.8 }
    if (g.house.lineOfSight(k, at, g.doors) && addTrap(g, TRAPS[input.pocket], at)) { k.trapT = C.trap.playerEvery; emit(g, 'settrap', at) } else emit(g, 'nope', at, p.id)
  }
  useButton(g, p, input, dt)
}

function stepKidComputer(g: Game, dt: number) {
  const k = g.kid
  k.trapT -= dt
  if (k.pause > 0) { k.pause -= dt; k.act = 'resting'; return }
  k.calm = Math.max(0, k.calm - dt)
  const seen = free(g).filter((p) => kidSees(g, p)).sort((a, b) => dist(k, a) - dist(k, b))[0]
  if (seen) {
    if (k.chase !== seen.id) emit(g, 'spotted', k, seen.id)
    if (seen.cup !== null) k.suspect = seen.id // a walking cup
    Object.assign(k, { mode: 'chase', act: 'chasing', chase: seen.id, goal: { x: seen.x, z: seen.z }, search: 0, job: null })
    k.ran += dt
    k.grabT = canCatch(g, seen) ? k.grabT + dt : 0
    if (k.grabT >= C.kid.grab) { k.grabT = 0; return capture(g, seen) }
    if (k.ran > C.kid.wind) {
      Object.assign(k, { ran: 0, pause: C.kid.rest, mode: 'jobs', chase: null, goal: null, suspect: null, bored: seen.id, boredT: g.clock + C.kid.rest + C.kid.bored })
      emit(g, 'puff', k)
      return
    }
    goTo(g, k, seen, 'kid', C.kid.run, dt)
    return
  }
  k.ran = Math.max(0, k.ran - dt * 0.7)
  if (k.mode === 'chase') { k.mode = 'look'; k.chase = null; k.hurry = true }
  if (k.mode === 'look' && k.goal) {
    k.act = 'looking'
    if (k.search > 0) {
      k.search -= dt
      k.yaw += Math.sin(g.clock * 2.6) * 2.6 * dt
      if (k.search <= 0) { k.mode = 'jobs'; k.goal = null; k.suspect = null }
    } else if (goTo(g, k, k.goal, 'kid', k.hurry ? C.kid.run * 0.9 : C.kid.walk, dt)) {
      k.search = C.kid.search
      // Something was here. If there is a cup on the spot, he looks under it.
      const near = g.cups.filter((o) => dist(o, k.goal!) < 1.5 && dist(o, k) < 3 && g.house.lineOfSight(k, o, g.doors))[0]
      if (near) liftCup(g, near.id)
    }
    return
  }
  k.mode = 'jobs'
  if (g.dark > 0) {
    // No light, no chores. He feels his way to the fuse box.
    k.act = 'mending'
    if ((dist(k, g.house.fuseSpot) < 0.7 || goTo(g, k, g.house.fuseSpot, 'kid', C.kid.walk, dt)) && (k.mendT += dt) >= C.power.mend) lightsOn(g)
    return
  }
  // Fresh messes first, he does not want Mom to see them.
  const atCage = (c: Vec) => Number(k.calm > 0 && dist(c, g.house.cageOut) < 14)
  const todo = g.chores.filter((c) => c.done < c.need).sort((a, b) => atCage(a) - atCage(b) || Number(b.prank >= 0) - Number(a.prank >= 0) || dist(k, a) - dist(k, b))
  const j = todo.find((c) => c.id === k.job) ?? todo[0]
  if (j) {
    k.job = j.id
    if (dist(k, j) < 0.7 || goTo(g, k, j, 'kid', C.kid.walk, dt)) {
      k.act = 'working'
      work(g, j, dt)
      const cup = j.done >= j.need && g.cups.find((o) => dist(o, k) < C.cup.near)
      if (cup && g.rng() < C.cup.curious) Object.assign(k, { mode: 'look', goal: { x: cup.x, z: cup.z }, search: 0, hurry: false })
    } else k.act = 'walking'
  } else {
    // No work left: he roams the house looking for burglars.
    k.act = 'free'
    k.goal ??= g.house.randomSpot(pick(g, g.house.rooms), g.rng)
    if (goTo(g, k, k.goal, 'kid', C.kid.walk * 1.15, dt)) { k.goal = null; k.mode = 'look'; k.goal = { x: k.x, z: k.z }; k.search = 1.5 }
  }
  if (k.trapT <= 0 && k.act !== 'working') {
    const at = { x: k.x - Math.sin(k.yaw) * 1.2, z: k.z - Math.cos(k.yaw) * 1.2 }
    if (addTrap(g, pick(g, TRAPS), at)) { emit(g, 'settrap', at); k.trapT = (byNight(g, C.trap.every) / C.trap.level[g.trapLevel]) * (0.7 + g.rng() * 0.6) } else k.trapT = 2
  }
}

export function capture(g: Game, p: Player) {
  if (p.stuckBy !== null) letGo(g, p)
  loseCup(g, p, true)
  dropEverything(g, p)
  emit(g, 'caught', p, p.id)
  const i = g.players.indexOf(p)
  Object.assign(p, { status: 'caged', cagedAt: g.clock, lock: C.cageTime, crouch: false, kx: 0, kz: 0, holdT: 0, y: 0, vy: 0, x: g.house.cage.x0 + 0.8 + (i % 5) * 0.95, z: g.house.cage.z0 + 0.8 + Math.floor(i / 5) * 1.2 })
  Object.assign(g.kid, { pause: C.kid.pause + C.kid.pausePerExtra * Math.max(0, g.crew - 4), calm: C.kid.calm, job: null, chase: null, goal: null, path: [], search: 0, mode: 'jobs', ran: 0 })
  g.roomVersion++
}

// ---- The cat ----

export function wakeCat(g: Game, prey: string | null) {
  Object.assign(g.cat, { st: 'waking', t: C.cat.getUp, prey, smell: prey ? C.cat.smell + C.cat.getUp : 0, lost: 0, unseen: 0, goal: null, path: [], toy: null, forgot: null })
  g.meter = 100
  emit(g, 'wake', g.cat, prey ?? undefined)
}

/** Boxes keep the cat out, and so do mouse holes and table tops. */
const edible = (p: Player | undefined): p is Player => !!p && p.status === 'free' && !p.gone && p.hole === null && p.stuckBy === null

function catSees(g: Game, p: Player): boolean {
  if (!edible(p) || (g.house.hidden(p) && p.crouch && dist(g.cat, p) > 3)) return false
  if (g.cat.prey !== p.id && p.cup !== null && g.clock - p.movedAt > C.cup.settle) return false
  return dist(g.cat, p) < C.cat.sight && g.house.lineOfSight(g.cat, p, g.doors, 1.6)
}

export const catReach = (p: Body, deep = 0) => C.cat.bite + (deep ? 0.65 : p.y > 0.3 ? C.cat.pounce : 0)

/** Curls up in its basket, or right here when a closed door is in the way. */
function catToBed(c: Cat) { Object.assign(c, { st: 'returning', prey: null, forgot: null, toy: null, path: [], repath: 0 }) }

function hunt(g: Game, c: Cat, prey: Player) {
  if (c.st !== 'hunting') Object.assign(c, { st: 'hunting', t: C.cat.hunt, toy: null, path: [] })
  Object.assign(c, { prey: prey.id, forgot: null, lost: 0, unseen: 0, goal: { x: prey.x, z: prey.z } })
  emit(g, 'meow', c, prey.id)
}

function stepCat(g: Game, dt: number) {
  const c = g.cat
  c.t -= dt
  if (c.st === 'asleep') {
    g.quiet += dt
    if (g.meter >= 100) wakeCat(g, null)
    else if (g.quiet > C.quietBeforeDrain) g.meter = Math.max(0, g.meter - C.drain * dt)
    return
  }
  if (c.st === 'waking') {
    if (c.t <= 0) { c.st = 'hunting'; c.t = C.cat.hunt }
    return
  }
  if (c.st === 'eating') { if (c.t <= 0) catToBed(c); return }
  if (c.st === 'returning') {
    if (goTo(g, c, g.house.basket, 'cat', C.cat.stroll, dt)) { c.st = 'asleep'; g.meter = 0; g.quiet = 0; emit(g, 'sleep', c) }
    return
  }
  const seen = free(g).filter((p) => catSees(g, p)).sort((a, b) => dist(c, a) - dist(c, b))
  if (c.st === 'playing') {
    const toy = lootById(g, c.toy)
    // Whoever takes the toy, stands on the cat, or is new and close by is more fun than the toy.
    const thief = toy?.at !== 'floor' ? find(g, toy?.by[0] ?? null) : undefined
    const other = edible(thief) ? thief : seen.find((p) => dist(c, p) < (p.id !== c.forgot ? C.cat.distracted : c.t < C.cat.play - C.cat.headStart ? 1.8 : 0))
    if (other) return hunt(g, c, other)
    if (!toy || toy.at !== 'floor' || c.t <= 0) {
      if (toy?.at === 'floor') { toy.at = 'gone'; g.lootVersion++ }
      return catToBed(c)
    }
    if (dist(c, toy) > 1) goTo(g, c, toy, 'cat', C.cat.speed, dt)
    else if (Math.floor(g.clock) !== Math.floor(g.clock - dt)) emit(g, 'squeak', c)
    return
  }
  c.unseen = seen.length ? 0 : c.unseen + dt
  if (c.t <= 0 || c.unseen > C.cat.giveUp) return catToBed(c)
  c.smell -= dt
  let prey = find(g, c.prey)
  if (prey && (seen.includes(prey) || (c.smell > 0 && edible(prey)))) { c.lost = 0; c.goal = { x: prey.x, z: prey.z } } else {
    c.lost += dt
    if (seen[0]) { hunt(g, c, seen[0]); prey = seen[0] }
    else if (c.lost > C.cat.lose) { prey = undefined; c.prey = null }
  }
  if (edible(prey) && c.lost === 0) {
    const near = dist(c, prey)
    // A paw reaches a little way under furniture. Crawl to the middle to be safe.
    const deep = g.house.hidden(prey) && prey.crouch ? g.house.depthUnder(prey) : 0
    if (near < catReach(prey, deep) && deep < 0.9 && prey.y < C.cat.jump && g.house.lineOfSight(c, prey, g.doors, 1.6)) return eat(g, prey)
  }
  if (c.goal) {
    const chasing = c.lost === 0
    if (goTo(g, c, c.goal, 'cat', chasing ? C.cat.speed : C.cat.stroll * 1.3, dt) && !chasing) c.goal = null
  } else if (!prey) c.goal = g.house.randomSpot(g.house.roomAt(c) ?? pick(g, g.house.rooms), g.rng)
}

export function eat(g: Game, p: Player) {
  loseCup(g, p, true)
  dropEverything(g, p)
  Object.assign(p, { status: 'eaten', backIn: C.cat.eatenFor, shaking: false, crouch: false, kx: 0, kz: 0, vy: 0, y: 0, holdT: 0, moving: 0 })
  Object.assign(g.cat, { st: 'eating', t: C.cat.chew, prey: null, goal: null, path: [] })
  g.roomVersion++
  emit(g, 'eaten', g.cat, p.id)
}

// ---- One tick ----

const seesSack = (g: Game, p: Player) =>
  p.status === 'free' && p.hole === null && dist(p, g.house.sack) < C.sackSight && facing(p, g.house.sack) > 0.4 && g.house.lineOfSight(p, g.house.sack, g.doors, 1.5)

export function step(g: Game, dt: number) {
  g.clock += dt
  for (const p of g.players) if (!p.gone) stepPlayer(g, p, dt)
  if (g.phase === 'reveal') {
    g.revealT -= dt
    if (g.revealT <= 0) startNight(g)
    return
  }
  if (g.phase !== 'night') return
  for (const p of g.players) {
    if (p.gone) continue
    stepTraps(g, p)
    const cup = g.cups.find((o) => o.id === p.cup)
    if (cup) Object.assign(cup, { x: p.x, z: p.z, y: p.y })
    if (cup && disguised(g, p) && dist(p, g.kid) < C.mission.cupNear) credit(g, p, 'cup', dt)
  }
  g.fuse = Math.max(0, g.fuse - dt)
  if (g.dark > 0 && (g.dark -= dt) <= 0) lightsOn(g)
  stepCarried(g)
  if (kidIsComputer(g)) stepKidComputer(g, dt)
  stepCat(g, dt)
  for (const p of g.players) if (seesSack(g, p)) p.lastSack = sackValue(g)
  const before = g.time
  g.time -= dt
  if (before > C.momWarning && g.time <= C.momWarning) emit(g, 'mom', g.house.window)
  checkNightOver(g)
}

// ---- What each player is allowed to know ----

export interface SnapPlayer extends Vec { id: string; y: number; yaw: number; crouch: boolean; moving: number; status: Status; talk: number; stuck: TrapKind | null; hole: boolean; cup: boolean }
export interface Snap {
  t: number
  ack: number
  phase: Phase
  time: number
  meter: number
  kid: { x: number; z: number; yaw: number; act: KidAct; chase: string | null; job: string; work: number; left: number }
  cat: { x: number; z: number; yaw: number; st: CatState; prey: string | null; toy: number | null }
  dark: number
  /** Every paper cup, with nothing to tell which ones are hollow. */
  cups: { id: number; x: number; z: number; y: number }[]
  players: SnapPlayer[]
  me: {
    x: number; z: number; y: number; vy: number; crouch: boolean; status: Status; pockets: ({ kind: LootKind; value: number } | null)[]; held: number | null
    sack: number; target: Target | null; hold: number; hole: number | null; mul: number; home: number | null; shakers: number; stuck: number; backIn: number; trapCd: number; tired: boolean; cup: number | null
    mission: { text: string; done: number; need: number; ok: boolean; reward: number } | null
  }
  doors: boolean[]
  fx: Fx[]
}
export interface SeenLoot extends Vec { id: number; kind: LootKind; big: boolean; y: number; by: string[] }
export interface HouseInfo { chores: { id: number; label: string; x: number; z: number; prank: number; done: boolean }[]; traps: Trap[]; pranked: boolean[] }
export interface RoomInfo {
  code: string
  you: string
  host: string
  phase: Phase
  mode: Mode
  night: number
  nights: number
  quota: number
  map: MapId
  mapPick: MapPick
  trapLevel: TrapLevel
  minPlayers: number
  voice: boolean
  players: { id: string; name: string; color: number; money: number; connected: boolean; status: Status }[]
  reveal: Reveal | null
}

const round = (n: number) => Math.round(n * 100) / 100

export function viewFor(g: Game, p: Player): Snap {
  const k = g.kid, c = g.cat
  const isKid = p.status === 'kid', m = p.mission
  const j = k.act === 'working' && k.job !== null ? g.chores[k.job] : null
  const trapOf = (q: Player) => (q.stuckBy === null ? null : g.traps.find((t) => t.id === q.stuckBy)?.kind ?? null)
  const job = p.target?.act === 'job' ? g.chores[p.target.id as number] : null
  return {
    t: round(g.clock),
    ack: p.ack,
    phase: g.phase,
    time: Math.max(0, Math.ceil(g.time)),
    meter: Math.round(g.meter),
    kid: { x: round(k.x), z: round(k.z), yaw: round(k.yaw), act: k.act, chase: k.chase, job: j?.label ?? '', work: j ? round(j.done / j.need) : 0, left: jobsLeft(g) },
    cat: { x: round(c.x), z: round(c.z), yaw: round(c.yaw), st: c.st, prey: c.prey, toy: c.toy },
    dark: Math.max(0, Math.ceil(g.dark)),
    cups: g.cups.map((o) => ({ id: o.id, x: round(o.x), z: round(o.z), y: round(o.y) })),
    // The kid is not told about burglars in mouse holes or under cups.
    players: active(g).filter((q) => q === p || (q.hole === null && q.cup === null) || !isKid).map((q) => ({ id: q.id, x: round(q.x), z: round(q.z), y: round(q.y), yaw: round(q.yaw), crouch: q.crouch, moving: q.moving, status: q.status, talk: round(q.voice), stuck: trapOf(q), hole: q.hole !== null, cup: q.cup !== null })),
    me: {
      x: isKid ? k.x : p.x, z: isKid ? k.z : p.z, y: p.y, vy: p.vy, crouch: p.crouch, status: p.status, held: p.held, sack: p.lastSack, target: p.target,
      pockets: p.pockets.map((id) => (id === null ? null : { kind: g.loot[id].kind, value: g.loot[id].value })),
      hold: job ? round(job.done / job.need) : p.target?.hold ? round(p.holdT / p.target.hold) : 0,
      hole: p.hole, mul: isKid ? (k.pause > 0 ? 0 : 1) : p.stuckBy !== null ? 0 : p.slow, stuck: Math.ceil(p.stuck), backIn: Math.ceil(p.status === 'caged' ? p.lock : p.backIn), home: p.home, shakers: p.status === 'caged' || p.status === 'eaten' ? shakers(g, p.status) : 0, trapCd: Math.ceil(Math.max(0, k.trapT)), tired: k.tired, cup: p.cup,
      mission: m && { text: m.text, done: Math.floor(m.kind === 'pockets' ? Math.min(m.need, fullPockets(g, p)) : m.done), need: m.need, ok: m.kind === 'last' ? false : missionDone(g, p), reward: byNight(g, C.mission.reward) },
    },
    doors: g.doors,
    fx: g.fx,
  }
}

/** Loot in the open. Pocketed and sacked items are simply not there. */
export const lootInView = (g: Game): SeenLoot[] =>
  g.loot.filter((l) => l.at === 'floor' || l.at === 'held').map((l) => ({ id: l.id, kind: l.kind, big: l.big, x: round(l.x), z: round(l.z), y: round(l.y), by: l.by }))

export const houseInfo = (g: Game): HouseInfo => ({
  chores: g.chores.map((c) => ({ id: c.id, label: c.label, x: c.x, z: c.z, prank: c.prank, done: c.done >= c.need })),
  traps: g.traps,
  pranked: g.pranked,
})

