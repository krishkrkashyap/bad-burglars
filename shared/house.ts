import { C } from './constants.ts'

// The house as a floor plan with heights: x to the east, z to the south, y up.
// Collision, path finding and the 3D model are all built from this data.

export interface Vec { x: number; z: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Room extends Rect { id: string; extra?: boolean; loot: number }
export interface Door extends Rect { id: number; axis: 'x' | 'z'; extra?: boolean; startOpen?: boolean }
export type Kind = 'wardrobe' | 'fridge' | 'counter' | 'shelf' | 'leg' | 'crate' | 'clock' | 'tub' | 'plant' | 'block' | 'table' | 'bed' | 'sofa' | 'dresser' | 'bench' | 'desk'
/** Furniture fills the space between y0 and y1. Low furniture starts above the floor, so burglars can crawl under it. */
export interface Box extends Rect { kind: Kind; y0: number; y1: number }

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 })
const T = 0.2 // half wall thickness
export const UNDER = 1.05 // clearance under low furniture

/** Wall pieces along a line, with gaps for doorways. */
const wallX = (z: number, x0: number, x1: number, gaps: [number, number][] = []) => cut(x0, x1, gaps).map(([a, b]) => r(a - T, z - T, b + T, z + T))
const wallZ = (x: number, z0: number, z1: number, gaps: [number, number][] = []) => cut(z0, z1, gaps).map(([a, b]) => r(x - T, a - T, x + T, b + T))
function cut(a: number, b: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  let from = a
  for (const [g0, g1] of gaps) {
    out.push([from, g0 - T])
    from = g1 + T
  }
  out.push([from, b])
  return out
}

const rooms: Room[] = [
  { id: 'exit', ...r(0, 20, 18, 32), loot: 0 },
  { id: 'hall', ...r(0, 14, 44, 20), loot: 1 },
  { id: 'living', ...r(0, 0, 20, 14), loot: 3 },
  { id: 'kitchen', ...r(20, 0, 44, 14), loot: 3 },
  { id: 'bedroom', ...r(18, 20, 44, 32), loot: 3 },
  { id: 'study', ...r(44, 0, 60, 17), loot: 3, extra: true },
  { id: 'bath', ...r(44, 17, 60, 32), loot: 2, extra: true },
]

const walls: Rect[] = [
  ...wallX(0, 0, 60),
  ...wallX(32, 0, 60),
  ...wallZ(0, 0, 32),
  ...wallZ(60, 0, 32),
  ...wallX(14, 0, 44, [[8, 11], [30, 33]]),
  ...wallX(20, 0, 44, [[6, 9], [28, 31]]),
  ...wallZ(20, 0, 14, [[5, 9]]), // open archway, living room to kitchen
  ...wallZ(18, 20, 32, [[25, 28]]),
  ...wallZ(44, 0, 32, [[14, 17], [17, 20]]),
  ...wallX(17, 44, 60, [[52, 55]]),
]

const door = (id: number, axis: 'x' | 'z', a: number, line: number, opts: Partial<Door> = {}): Door =>
  ({ id, axis, ...(axis === 'x' ? r(a, line - 0.12, a + 3, line + 0.12) : r(line - 0.12, a, line + 0.12, a + 3)), ...opts })

const doors: Door[] = [
  door(0, 'x', 8, 14), // living
  door(1, 'x', 30, 14, { startOpen: true }), // kitchen
  door(2, 'x', 6, 20, { startOpen: true }), // exit room
  door(3, 'x', 28, 20), // bedroom
  door(4, 'z', 25, 18), // exit room to bedroom
  door(5, 'z', 14, 44, { extra: true }), // study
  door(6, 'z', 17, 44, { extra: true }), // bathroom
  door(7, 'x', 52, 17, { extra: true }), // study to bathroom
]

const solid = (kind: Kind, y1: number, ...p: [number, number, number, number]): Box => ({ kind, y0: 0, y1, ...r(...p) })
const cover = (kind: Kind, y1: number, ...p: [number, number, number, number]): Box => ({ kind, y0: UNDER, y1, ...r(...p) })
export const TABLE = 4 // height of a table top
const table = (x0: number, z0: number, x1: number, z1: number): Box[] => [
  { kind: 'table', y0: TABLE - 0.4, y1: TABLE, ...r(x0, z0, x1, z1) },
  ...[[x0 + 0.5, z0 + 0.5], [x1 - 0.5, z0 + 0.5], [x0 + 0.5, z1 - 0.5], [x1 - 0.5, z1 - 0.5]].map(([x, z]) => solid('leg', TABLE - 0.4, x - 0.3, z - 0.3, x + 0.3, z + 0.3)),
]
/** Toy blocks: a staircase of jumps, each no higher than a burglar can hop. */
const block = (y1: number, x: number, z: number): Box => solid('block', y1, x, z, x + 1.5, z + 1.5)

const boxes: Box[] = [
  // Living room
  ...table(8, 3.5, 13, 7.5),
  block(1.1, 8, 7.6), block(2.1, 9.6, 7.6), block(3.1, 11.2, 7.6),
  cover('sofa', 3, 0.2, 0.2, 3.7, 8),
  cover('bench', 2.4, 16.4, 10.6, 19.8, 13.8),
  solid('shelf', 8, 14, 0.3, 19.5, 1.8),
  // Kitchen
  solid('fridge', 8.5, 20.4, 0.3, 24, 3),
  solid('counter', 3.7, 24.2, 0.3, 33, 2.2),
  block(2.8, 33.1, 0.4), block(1.9, 34.7, 0.4), block(1, 36.3, 0.4),
  ...table(26, 5.5, 33, 9.5),
  block(3.1, 33.1, 5.6), block(2.1, 33.1, 7.2), block(1.1, 33.1, 8.8),
  cover('bench', 2.4, 38, 10.6, 41.5, 13.8),
  // Hall
  solid('clock', 8, 0.2, 14.2, 1.7, 16.2),
  cover('bench', 2.2, 18, 14.4, 24, 16),
  solid('plant', 3.5, 35, 18.2, 36.5, 19.7),
  // Exit room
  solid('crate', 1.9, 13.5, 29.5, 17.8, 31.8),
  solid('crate', 1, 11.8, 30, 13.4, 31.8),
  cover('bench', 2.4, 0.2, 20.2, 3.8, 23),
  // Bedroom
  cover('dresser', 4.5, 18.2, 20.2, 21, 23.6),
  cover('bed', 3, 32, 24, 38, 31.5),
  block(1.9, 30.3, 29.9), block(1, 28.7, 29.9),
  solid('wardrobe', 8.5, 41.4, 27.5, 43.8, 31.8),
  // Study
  solid('shelf', 8, 45, 0.3, 53, 1.8),
  ...table(49, 6, 55, 10),
  block(3.1, 47.4, 6), block(2.1, 47.4, 7.6), block(1.1, 47.4, 9.2),
  cover('desk', 3.8, 56.5, 0.2, 59.8, 6),
  // Bathroom
  solid('tub', 2.4, 55.6, 27.6, 59.8, 31.8),
  cover('bench', 2.2, 44.2, 22, 48.5, 25),
]

/** Mouse holes in the skirting boards. They are all connected inside the walls. */
export interface Hole extends Vec { dx: number; dz: number; room: string; extra?: boolean }
const holes: Hole[] = [
  { x: 6.5, z: 13.7, dx: 0, dz: -1, room: 'living room' },
  { x: 13, z: 14.3, dx: 0, dz: 1, room: 'hall, west' },
  { x: 36, z: 13.7, dx: 0, dz: -1, room: 'kitchen' },
  { x: 15, z: 20.3, dx: 0, dz: 1, room: 'exit room' },
  { x: 25, z: 20.3, dx: 0, dz: 1, room: 'bedroom' },
  { x: 38.5, z: 19.7, dx: 0, dz: -1, room: 'hall, east' },
  { x: 58, z: 16.7, dx: 0, dz: -1, room: 'study', extra: true },
  { x: 48, z: 17.3, dx: 0, dz: 1, room: 'bathroom', extra: true },
]

/** Things to break or spill. Loud ones wake the cat at once. The mess lands on the floor at mx, mz. */
export type PrankKind = 'plates' | 'tea' | 'vase' | 'milk' | 'flour' | 'toys' | 'laundry' | 'books' | 'soap' | 'ink'
export interface Prank extends Vec { y: number; mx: number; mz: number; kind: PrankKind; loud: boolean; does: string; chore: string; extra?: boolean }
const pranks: Prank[] = [
  { kind: 'plates', x: 27, z: 8.7, y: TABLE, mx: 27, mz: 10.6, loud: true, does: 'Smash the plates', chore: 'Sweep up the plates' },
  { kind: 'plates', x: 30, z: 1.4, y: 3.7, mx: 30, mz: 3.4, loud: true, does: 'Smash the bowls', chore: 'Sweep up the bowls' },
  { kind: 'tea', x: 31.6, z: 6.4, y: TABLE, mx: 31.5, mz: 4.4, loud: true, does: 'Spill the milk tea', chore: 'Mop up the milk tea' },
  { kind: 'tea', x: 8.8, z: 4.4, y: TABLE, mx: 6.6, mz: 4.4, loud: true, does: 'Spill the milk tea', chore: 'Mop up the milk tea' },
  { kind: 'vase', x: 25.4, z: 18.9, y: 0, mx: 25.4, mz: 18, loud: true, does: 'Knock over the vase', chore: 'Clean up the vase' },
  { kind: 'milk', x: 42.6, z: 7.6, y: 0, mx: 41.6, mz: 7.6, loud: true, does: 'Tip over the milk', chore: 'Mop up the milk' },
  { kind: 'flour', x: 21.4, z: 12.4, y: 0, mx: 22.8, mz: 11.8, loud: false, does: 'Rip the flour bag', chore: 'Sweep up the flour' },
  { kind: 'toys', x: 24, z: 30.8, y: 0, mx: 24.4, mz: 29, loud: false, does: 'Dump the toy box', chore: 'Pick up the toys' },
  { kind: 'laundry', x: 42.4, z: 22, y: 0, mx: 41, mz: 23, loud: false, does: 'Throw the laundry about', chore: 'Fold the laundry again' },
  { kind: 'books', x: 57.6, z: 11, y: 0, mx: 56.8, mz: 12.6, loud: false, does: 'Topple the books', chore: 'Stack the books', extra: true },
  { kind: 'ink', x: 53.6, z: 7, y: TABLE, mx: 52, mz: 4.4, loud: true, does: 'Spill the ink', chore: 'Scrub out the ink', extra: true },
  { kind: 'soap', x: 52.6, z: 30.8, y: 0, mx: 51.6, mz: 29.4, loud: false, does: 'Squirt the shampoo', chore: 'Wipe up the shampoo', extra: true },
]

/** Jobs Mom left. The spot is where the kid stands to do them. */
export interface Job extends Vec { label: string; extra?: boolean }
const jobs: Job[] = [
  { label: 'Wash the dishes', x: 27.5, z: 3.7 },
  { label: 'Tidy the fridge', x: 22.5, z: 4.5 },
  { label: 'Make the bed', x: 30.5, z: 26.5 },
  { label: 'Clean your room', x: 24.5, z: 26.5 },
  { label: 'Sweep the hall', x: 14.5, z: 17.5 },
  { label: 'Dust the shelf', x: 16.5, z: 3.5 },
  { label: 'Fluff the cushions', x: 5.5, z: 6.5 },
  { label: 'Water the plant', x: 33.5, z: 17.5 },
  { label: 'Hang up the coats', x: 10.5, z: 22.5 },
  { label: 'Do your homework', x: 51.5, z: 11.5, extra: true },
  { label: 'Scrub the tub', x: 54.5, z: 28.5, extra: true },
]

export const HOUSE = {
  w: 60,
  d: 32,
  rooms,
  walls,
  doors,
  boxes,
  holes,
  pranks,
  jobs,
  sack: { x: 3.2, z: 29.6 } as Vec,
  window: { x: 0.4, z: 26.5 } as Vec,
  spawn: { x: 9, z: 26 } as Vec,
  cage: r(37.8, 0.2, 43.8, 4.8),
  kid: { x: 26.5, z: 25 } as Vec,
  basket: { x: 2.4, z: 11.9 } as Vec,
}

export interface Doors { open: boolean[]; extra: boolean }

export const inRect = (p: Vec, q: Rect, pad = 0) => p.x > q.x0 - pad && p.x < q.x1 + pad && p.z > q.z0 - pad && p.z < q.z1 + pad
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)
export const nearest = (p: Vec, q: Rect): Vec => ({ x: Math.min(Math.max(p.x, q.x0), q.x1), z: Math.min(Math.max(p.z, q.z0), q.z1) })
const gap = (p: Vec, q: Rect) => dist(p, nearest(p, q))
export const roomAt = (p: Vec) => rooms.find((q) => inRect(p, q))

function pushOut(p: Vec, radius: number, q: Rect) {
  const n = nearest(p, q)
  const dx = p.x - n.x
  const dz = p.z - n.z
  const d = Math.hypot(dx, dz)
  if (d >= radius) return
  if (d > 1e-6) {
    p.x = n.x + (dx / d) * radius
    p.z = n.z + (dz / d) * radius
    return
  }
  const left = p.x - q.x0, right = q.x1 - p.x, up = p.z - q.z0, down = q.z1 - p.z
  const m = Math.min(left, right, up, down)
  if (m === left) p.x = q.x0 - radius
  else if (m === right) p.x = q.x1 + radius
  else if (m === up) p.z = q.z0 - radius
  else p.z = q.z1 + radius
}

// ---- Burglar bodies ----

/** y is the height of the feet, vy the vertical speed. */
export interface Body extends Vec { y: number; vy: number }

/** The highest surface under these feet. */
export function groundAt(p: Vec, feet: number): number {
  let g = 0
  for (const b of boxes) if (b.y1 > g && b.y1 <= feet + C.stepUp && inRect(p, b, 0.12)) g = b.y1
  return g
}

/** Something hangs too low over this spot to stand up. */
export const mustDuck = (p: Body) => boxes.some((b) => b.y0 > p.y + C.ducked - 0.01 && b.y0 < p.y + C.standing && gap(p, b) < C.bodyRadius - 0.02)
/** Out of sight: the middle of the body is under low furniture. */
export const hidden = (p: Body) => p.y < 0.4 && boxes.some((b) => b.y0 === UNDER && inRect(p, b))
/** Standing under a table top. */
export const underTable = (p: Body) => boxes.some((b) => b.kind === 'table' && p.y < b.y0 && inRect(p, b))
/** Nothing solid stands on this spot of the floor. */
export const clearFloor = (p: Vec) => !inRect(p, HOUSE.cage) && !boxes.some((b) => b.y0 === 0 && inRect(p, b))
/** How far in under the furniture, for paws that reach under the edge. */
export const depthUnder = (p: Vec) => Math.max(0, ...boxes.filter((b) => b.y0 === UNDER && inRect(p, b)).map((b) => Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z)))

/** Slides a burglar sideways through the house at their current height. */
export function moveBody(from: Vec & { y?: number }, dx: number, dz: number, low: boolean, doorState: Doors): Vec {
  const p = { x: from.x + dx, z: from.z + dz }
  const feet = from.y ?? 0
  const head = feet + (low ? C.ducked : C.standing)
  for (let i = 0; i < 3; i++) {
    for (const b of boxes) if (b.y1 > feet + C.stepUp && b.y0 < head) pushOut(p, C.bodyRadius, b)
    pushOut(p, C.bodyRadius, HOUSE.cage)
    for (const d of doors) if (!doorState.open[d.id]) pushOut(p, C.bodyRadius, d)
    for (const w of walls) pushOut(p, C.bodyRadius, w)
  }
  return p
}

/** Gravity and landing. Returns the new height and speed, and how fast the burglar hit the ground. */
export function fall(p: Body, low: boolean, dt: number): { y: number; vy: number; hit: number } {
  const ground = groundAt(p, p.y)
  if (p.y <= ground + 0.001 && p.vy <= 0) return { y: ground, vy: 0, hit: 0 }
  let y = p.y + p.vy * dt - 0.5 * C.gravity * dt * dt
  let vy = p.vy - C.gravity * dt
  const tall = low ? C.ducked : C.standing
  for (const b of boxes) if (vy > 0 && b.y0 >= p.y + tall - 0.05 && y + tall > b.y0 && inRect(p, b, 0.1)) { y = Math.max(p.y, b.y0 - tall); vy = 0 }
  if (vy <= 0 && y <= ground) return { y: ground, vy: 0, hit: -vy }
  return { y, vy, hit: 0 }
}

// ---- Sight ----

function crosses(a: Vec, b: Vec, q: Rect): boolean {
  let t0 = 0, t1 = 1
  for (const [s, d, lo, hi] of [[a.x, b.x - a.x, q.x0, q.x1], [a.z, b.z - a.z, q.z0, q.z1]]) {
    if (Math.abs(d) < 1e-9) {
      if (s < lo || s > hi) return false
      continue
    }
    const u = (lo - s) / d, v = (hi - s) / d
    t0 = Math.max(t0, Math.min(u, v))
    t1 = Math.min(t1, Math.max(u, v))
    if (t0 > t1) return false
  }
  return true
}

/** Walls, closed doors and furniture taller than the eye block the view. */
export function lineOfSight(a: Vec, b: Vec, doorState: Doors, eye = 5): boolean {
  for (const w of walls) if (crosses(a, b, w)) return false
  for (const d of doors) if (!doorState.open[d.id] && crosses(a, b, d)) return false
  for (const s of boxes) if (s.y0 === 0 && s.y1 > eye && s.kind !== 'leg' && crosses(a, b, s)) return false
  return true
}

// ---- Path finding on a 1 m grid ----

export type Walker = 'kid' | 'cat' | 'burglar'
const RADIUS: Record<Walker, number> = { kid: C.kid.radius, cat: C.cat.radius, burglar: C.bodyRadius + 0.05 }
/** What stops each walker at floor level. The kid is too tall for the space under tables. */
const blocksFor = (who: Walker) => boxes.filter((b) => who === 'kid' || b.y0 < (who === 'cat' ? 2 : C.standing))
const grids = new Map<string, Uint8Array>()

function grid(who: Walker, extra: boolean): Uint8Array {
  const key = who + extra
  const cached = grids.get(key)
  if (cached) return cached
  const g = new Uint8Array(HOUSE.w * HOUSE.d)
  const blocks: Rect[] = [...walls, HOUSE.cage, ...blocksFor(who), ...doors.filter((d) => d.extra && !extra)]
  for (let z = 0; z < HOUSE.d; z++) for (let x = 0; x < HOUSE.w; x++) {
    const p = { x: x + 0.5, z: z + 0.5 }
    if (blocks.some((q) => gap(p, q) < RADIUS[who])) g[z * HOUSE.w + x] = 1
  }
  grids.set(key, g)
  return g
}

/** Moves the kid when a player steers him. He pushes doors open by walking into them. */
export function moveKid(from: Vec, dx: number, dz: number, extra: boolean): Vec {
  const p = { x: from.x + dx, z: from.z + dz }
  const R = C.kid.radius - 0.05
  for (let i = 0; i < 3; i++) {
    for (const b of boxes) pushOut(p, R, b)
    pushOut(p, R, HOUSE.cage)
    for (const d of doors) if (d.extra && !extra) pushOut(p, R, d)
    for (const w of walls) pushOut(p, R, w)
  }
  return p
}

const cellOf = (p: Vec) => Math.min(HOUSE.d - 1, Math.max(0, Math.floor(p.z))) * HOUSE.w + Math.min(HOUSE.w - 1, Math.max(0, Math.floor(p.x)))
const centre = (c: number): Vec => ({ x: (c % HOUSE.w) + 0.5, z: Math.floor(c / HOUSE.w) + 0.5 })

/** Nearest open cell, preferring one in the same room so nobody searches on the wrong side of a wall. */
function freeCell(p: Vec, g: Uint8Array): number {
  const c = cellOf(p)
  if (!g[c]) return c
  const room = roomAt(p)
  let best = -1, bestD = Infinity
  for (let i = 0; i < g.length; i++) {
    if (g[i]) continue
    const m = centre(i)
    const d = dist(p, m) + (room && !inRect(m, room) ? 6 : 0)
    if (d < bestD) { bestD = d; best = i }
  }
  return best
}

export const canStand = (p: Vec, who: Walker, extra: boolean) => inRect(p, r(0, 0, HOUSE.w, HOUSE.d)) && !grid(who, extra)[cellOf(p)]

/** Way points from a to b, nearest reachable spot if b itself is blocked. Doors count as passable. */
export function findPath(a: Vec, b: Vec, who: Walker, extra: boolean): Vec[] {
  const g = grid(who, extra)
  const start = freeCell(a, g), goal = freeCell(b, g)
  const cost = new Float32Array(g.length).fill(Infinity)
  const prev = new Int32Array(g.length).fill(-1)
  const open = new Set([start])
  cost[start] = 0
  const goalP = centre(goal)
  // ponytail: linear scan for the best open cell, fine for 1920 cells. Use a heap if the house grows.
  while (open.size) {
    let cur = -1, best = Infinity
    for (const c of open) {
      const f = cost[c] + dist(centre(c), goalP)
      if (f < best) { best = f; cur = c }
    }
    if (cur === goal) break
    open.delete(cur)
    const cx = cur % HOUSE.w, cz = Math.floor(cur / HOUSE.w)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue
      const x = cx + dx, z = cz + dz
      if (x < 0 || z < 0 || x >= HOUSE.w || z >= HOUSE.d) continue
      const n = z * HOUSE.w + x
      if (g[n] || (dx && dz && (g[cz * HOUSE.w + x] || g[z * HOUSE.w + cx]))) continue
      const c = cost[cur] + (dx && dz ? 1.414 : 1)
      if (c < cost[n]) { cost[n] = c; prev[n] = cur; open.add(n) }
    }
  }
  if (cost[goal] === Infinity) return []
  const path: Vec[] = []
  for (let c = goal; c !== -1 && c !== start; c = prev[c]) path.unshift(centre(c))
  return path
}

/** Can the walker go straight from a to b? */
export function clearWalk(a: Vec, b: Vec, who: Walker, extra: boolean): boolean {
  const g = grid(who, extra)
  const n = Math.ceil(dist(a, b) / 0.4)
  for (let i = 1; i <= n; i++) if (g[cellOf({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n })]) return false
  return true
}

/** A random open spot in a room, away from furniture. */
export function randomSpot(q: Rect, rng: () => number, extra: boolean): Vec {
  const g = grid('kid', extra)
  for (let i = 0; i < 200; i++) {
    const p = { x: q.x0 + 1 + rng() * (q.x1 - q.x0 - 2), z: q.z0 + 1 + rng() * (q.z1 - q.z0 - 2) }
    if (!g[cellOf(p)]) return p
  }
  return centre(freeCell({ x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2 }, g))
}
