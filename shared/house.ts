import { C } from './constants.ts'

// The house as a flat floor plan: x to the east, z to the south.
// Both collision and the 3D model are built from this data.

export interface Vec { x: number; z: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Room extends Rect { id: string; extra?: boolean; loot: number }
export interface Door extends Rect { id: number; axis: 'x' | 'z'; extra?: boolean; startOpen?: boolean }
export type SolidKind = 'wardrobe' | 'fridge' | 'counter' | 'shelf' | 'leg' | 'crate' | 'clock' | 'tub' | 'plant'
export interface Solid extends Rect { kind: SolidKind; h: number }
export type CoverKind = 'bed' | 'sofa' | 'dresser' | 'bench' | 'desk'
export interface Cover extends Rect { kind: CoverKind; h: number }

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 })
const T = 0.2 // half wall thickness

/** Wall along x at height z, with gaps for doorways. */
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

const solid = (kind: SolidKind, h: number, ...p: [number, number, number, number]): Solid => ({ kind, h, ...r(...p) })
const legs = (x0: number, z0: number, x1: number, z1: number): Solid[] =>
  [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => solid('leg', 5, x - 0.4, z - 0.4, x + 0.4, z + 0.4))

/** Big tables: only the legs collide. The tops are drawn high above. */
const tables: Rect[] = [r(6, 5, 13, 10), r(26, 4, 34, 9), r(48, 6, 55, 11)]

const solids: Solid[] = [
  ...tables.flatMap((t) => legs(t.x0, t.z0, t.x1, t.z1)),
  solid('clock', 8, 0.3, 16, 1.8, 18),
  solid('plant', 4, 41.5, 18, 43, 19.5),
  solid('shelf', 8, 14, 0.3, 19.5, 1.8),
  solid('fridge', 8.5, 20.4, 0.3, 24, 3),
  solid('counter', 4.5, 24.2, 0.3, 36, 2),
  solid('wardrobe', 8.5, 39, 29, 43.7, 31.7),
  solid('crate', 2, 13.5, 29, 17, 31.5),
  solid('crate', 1.4, 11, 30, 13, 31.5),
  solid('shelf', 8, 45, 0.3, 53, 1.8),
  solid('tub', 3, 54, 27, 59.5, 31.5),
  solid('plant', 3.5, 44.6, 29.5, 46.2, 31.2),
]

const cover = (kind: CoverKind, h: number, ...p: [number, number, number, number]): Cover => ({ kind, h, ...r(...p) })
const covers: Cover[] = [
  cover('sofa', 3.4, 1, 1, 4, 9),
  cover('bench', 2.4, 15, 9.5, 18.5, 12.5),
  cover('bench', 2.4, 36.5, 10, 40, 13),
  cover('bench', 2.2, 18, 14.5, 25, 16.2),
  cover('dresser', 4.5, 19, 21, 21.5, 24),
  cover('bed', 3.2, 32, 24, 38, 31.5),
  cover('desk', 3.8, 55.5, 2, 59, 8),
  cover('bench', 2.2, 46, 22, 50, 25),
  cover('bench', 2.4, 1, 21, 3.5, 23.4),
]

export const HOUSE = {
  w: 60,
  d: 32,
  rooms,
  walls,
  doors,
  tables,
  solids,
  covers,
  sack: { x: 3.2, z: 29.6 } as Vec,
  window: { x: 0.4, z: 26.5 } as Vec,
  spawn: { x: 9, z: 26 } as Vec,
  cage: r(38.5, 0.8, 43, 4.8),
  bedside: { x: 30.3, z: 27.5 } as Vec,
}

export interface Doors { open: boolean[]; extra: boolean }

const all: Rect[] = [...walls, ...solids, HOUSE.cage]

export const inRect = (p: Vec, q: Rect, pad = 0) => p.x > q.x0 - pad && p.x < q.x1 + pad && p.z > q.z0 - pad && p.z < q.z1 + pad
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)
export const nearest = (p: Vec, q: Rect): Vec => ({ x: Math.min(Math.max(p.x, q.x0), q.x1), z: Math.min(Math.max(p.z, q.z0), q.z1) })

/** True when any part of the body is under low furniture. */
export const underCover = (p: Vec) => covers.some((c) => {
  const n = nearest(p, c)
  return Math.hypot(p.x - n.x, p.z - n.z) < C.bodyRadius - 0.02
})
/** Hidden from the giant: the middle of the body is under low furniture. */
export const hidden = (p: Vec) => covers.some((c) => inRect(p, c))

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

/** Moves a circle through the house and slides it along anything solid. */
export function moveBody(from: Vec, dx: number, dz: number, crouching: boolean, doorState: Doors): Vec {
  const p = { x: from.x + dx, z: from.z + dz }
  const low = crouching || underCover(from)
  for (let i = 0; i < 3; i++) {
    for (const q of all) pushOut(p, C.bodyRadius, q)
    for (const d of doors) if (!doorState.open[d.id]) pushOut(p, C.bodyRadius, d)
    if (!low) for (const c of covers) pushOut(p, C.bodyRadius, c)
  }
  return p
}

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

export function lineOfSight(a: Vec, b: Vec, doorState: Doors): boolean {
  for (const w of walls) if (crosses(a, b, w)) return false
  for (const s of solids) if (s.kind !== 'leg' && crosses(a, b, s)) return false
  for (const d of doors) if (!doorState.open[d.id] && crosses(a, b, d)) return false
  return true
}

// ---- Path finding on a 1 m grid ----

type Walker = 'giant' | 'burglar'
const grids = new Map<string, Uint8Array>()

function grid(who: Walker, extra: boolean): Uint8Array {
  const key = who + extra
  const cached = grids.get(key)
  if (cached) return cached
  const radius = who === 'giant' ? C.giantRadius : C.bodyRadius + 0.05
  const g = new Uint8Array(HOUSE.w * HOUSE.d)
  const blocks = [...all, ...covers, ...doors.filter((d) => d.extra && !extra)]
  for (let z = 0; z < HOUSE.d; z++) for (let x = 0; x < HOUSE.w; x++) {
    const p = { x: x + 0.5, z: z + 0.5 }
    if (blocks.some((q) => dist(p, nearest(p, q)) < radius)) g[z * HOUSE.w + x] = 1
  }
  grids.set(key, g)
  return g
}

const cellOf = (p: Vec) => Math.min(HOUSE.d - 1, Math.max(0, Math.floor(p.z))) * HOUSE.w + Math.min(HOUSE.w - 1, Math.max(0, Math.floor(p.x)))
const centre = (c: number): Vec => ({ x: (c % HOUSE.w) + 0.5, z: Math.floor(c / HOUSE.w) + 0.5 })

function freeCell(p: Vec, g: Uint8Array): number {
  const c = cellOf(p)
  if (!g[c]) return c
  let best = -1, bestD = Infinity
  for (let i = 0; i < g.length; i++) {
    if (g[i]) continue
    const d = dist(p, centre(i))
    if (d < bestD) { bestD = d; best = i }
  }
  return best
}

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
  const g = grid('giant', extra)
  for (let i = 0; i < 200; i++) {
    const p = { x: q.x0 + 1 + rng() * (q.x1 - q.x0 - 2), z: q.z0 + 1 + rng() * (q.z1 - q.z0 - 2) }
    if (!g[cellOf(p)]) return p
  }
  return centre(freeCell({ x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2 }, g))
}
