import { C } from './constants.ts'

// The houses. Each is a floor plan with heights: x to the east, z to the south, y up.
// Rooms are drawn once as plans and placed on a grid: a north row and a south row with a hall between.
// Collision, path finding and the 3D model are all built from this data.

export interface Vec { x: number; z: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export type RoomKind = 'exit' | 'hall' | 'living' | 'kitchen' | 'bedroom' | 'study' | 'bath' | 'playroom' | 'laundry'
export interface Room extends Rect { kind: RoomKind; loot: number }
export interface Door extends Rect { id: number; axis: 'x' | 'z'; startOpen: boolean }
export type Kind = 'wardrobe' | 'fridge' | 'counter' | 'shelf' | 'leg' | 'crate' | 'clock' | 'tub' | 'washer' | 'block' | 'table' | 'bed' | 'sofa' | 'dresser' | 'bench' | 'desk'
/** Furniture fills the space between y0 and y1. Low furniture starts above the floor, so burglars can crawl under it. face: 1 looks south, -1 north. */
export interface Box extends Rect { kind: Kind; y0: number; y1: number; face: 1 | -1 }
/** A mouse hole. dz points into the room. All holes are connected inside the walls. */
export interface Hole extends Vec { dz: 1 | -1; room: string }
export type PrankKind = 'plates' | 'tea' | 'vase' | 'milk' | 'flour' | 'toys' | 'laundry' | 'books' | 'soap' | 'ink' | 'plant' | 'paper'
/** Something to break or spill. Loud ones wake the cat at once. The mess lands on the floor at mx, mz. */
export interface Prank extends Vec { y: number; mx: number; mz: number; kind: PrankKind; loud: boolean; does: string; chore: string }
/** A job Mom left. The spot is where the kid stands to do it. */
export interface Job extends Vec { label: string }
/** y is the height of the feet, vy the vertical speed. */
export interface Body extends Vec { y: number; vy: number }
export type Walker = 'kid' | 'cat' | 'burglar'
export type MapId = 'cottage' | 'house' | 'mansion'

export const UNDER = 1.05 // clearance under low furniture
export const TABLE = 4 // height of a table top
const T = 0.2 // half wall thickness
const ROOM_W = 22, ROOM_D = 16, HALL = 7
const DEPTH = ROOM_D * 2 + HALL

const rect = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 })
export const inRect = (p: Vec, q: Rect, pad = 0) => p.x > q.x0 - pad && p.x < q.x1 + pad && p.z > q.z0 - pad && p.z < q.z1 + pad
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)
export const nearest = (p: Vec, q: Rect): Vec => ({ x: Math.min(Math.max(p.x, q.x0), q.x1), z: Math.min(Math.max(p.z, q.z0), q.z1) })
const gap = (p: Vec, q: Rect) => dist(p, nearest(p, q))

// ---- Room plans ----
// Every room is 22 by 16. In a plan z = 0 is the outer wall and z = 16 the hall side, whichever row it ends up in.
// Doors: to the hall at x 9-12, to the neighbours at z 9-12. Keep those ways clear.

interface Plan { name: string; loot: number; draw: (b: Pen) => void }

class Pen {
  constructor(private h: House, private ox: number, private south: boolean, private room: string) {}
  private at = (x: number, z: number): Vec => ({ x: this.ox + x, z: this.south ? DEPTH - z : z })
  private area(x0: number, z0: number, x1: number, z1: number): Rect {
    const a = this.at(x0, z0), b = this.at(x1, z1)
    return rect(a.x, Math.min(a.z, b.z), b.x, Math.max(a.z, b.z))
  }
  private get face(): 1 | -1 { return this.south ? -1 : 1 }
  solid(kind: Kind, y1: number, x0: number, z0: number, x1: number, z1: number, y0 = 0) { this.h.boxes.push({ kind, y0, y1, face: this.face, ...this.area(x0, z0, x1, z1) }) }
  cover(kind: Kind, y1: number, x0: number, z0: number, x1: number, z1: number) { this.solid(kind, y1, x0, z0, x1, z1, UNDER) }
  table(x0: number, z0: number, x1: number, z1: number) {
    this.solid('table', TABLE, x0, z0, x1, z1, TABLE - 0.4)
    for (const x of [x0 + 0.5, x1 - 0.5]) for (const z of [z0 + 0.5, z1 - 0.5]) this.solid('leg', TABLE - 0.4, x - 0.3, z - 0.3, x + 0.3, z + 0.3)
  }
  /** Toy blocks make a staircase, each step no higher than a burglar can hop. */
  block(y1: number, x: number, z: number) { this.solid('block', y1, x, z, x + 1.5, z + 1.5) }
  job(label: string, x: number, z: number) { this.h.jobs.push({ label, ...this.at(x, z) }) }
  prank(kind: PrankKind, loud: boolean, does: string, chore: string, x: number, z: number, y: number, mx: number, mz: number) {
    const m = this.at(mx, mz)
    this.h.pranks.push({ kind, loud, does, chore, ...this.at(x, z), y, mx: m.x, mz: m.z })
  }
  /** On the outer wall, or on the hall side. */
  hole(x: number, side: 'outer' | 'hall' = 'outer') {
    const into = side === 'outer' ? this.face : (-this.face as 1 | -1)
    this.h.holes.push({ ...this.at(x, side === 'outer' ? 0.3 : ROOM_D - 0.3), dz: into, room: this.room })
  }
  spot(name: 'sack' | 'spawn' | 'kid' | 'basket', x: number, z: number) { this.h[name] = this.at(x, z) }
  window(x: number) { this.h.window = { ...this.at(x, 0.4), dz: this.face } }
  cage(x0: number, z0: number, x1: number, z1: number) { this.h.cage = this.area(x0, z0, x1, z1); this.h.cageOut = this.at(x1 + 1.1, (z0 + z1) / 2) }
}

const plans: Record<Exclude<RoomKind, 'hall'>, Plan> = {
  exit: { name: 'exit room', loot: 0, draw(b) {
    b.window(11)
    b.spot('sack', 15, 2.6)
    b.spot('spawn', 11, 8.5)
    b.solid('crate', 1.9, 18.6, 0.2, 21.8, 2.8)
    b.solid('crate', 1, 17, 0.2, 18.5, 1.7)
    b.cover('bench', 2.4, 0.2, 0.2, 4.2, 3)
    b.hole(6.3)
    b.job('Hang up the coats', 4.5, 12.5)
    b.job('Sort the shoes', 17.5, 12.5)
    b.prank('plant', false, 'Tip over the plant', 'Sweep up the soil', 1.4, 14.6, 0, 2.8, 13.4)
  } },
  living: { name: 'living room', loot: 3, draw(b) {
    b.cover('sofa', 3, 0.2, 0.2, 7.4, 3.5)
    b.table(13.5, 3.6, 18.5, 7.2)
    b.block(1.1, 13.6, 7.3); b.block(2.1, 15.2, 7.3); b.block(3.1, 16.8, 7.3)
    b.spot('basket', 19.4, 14)
    b.hole(11.2)
    b.job('Fluff the cushions', 3.5, 5)
    b.job('Vacuum the rug', 7.5, 9.5)
    b.prank('tea', true, 'Spill the milk tea', 'Mop up the milk tea', 14.4, 4.6, TABLE, 12.2, 5.4)
    b.prank('vase', true, 'Knock over the vase', 'Clean up the vase', 1.3, 14.6, 0, 2.7, 13.4)
  } },
  kitchen: { name: 'kitchen', loot: 3, draw(b) {
    b.solid('fridge', 8.5, 0.2, 0.2, 4, 3)
    b.solid('counter', 3.7, 4.2, 0.2, 13, 2.2)
    b.block(2.8, 13.1, 0.3); b.block(1.9, 14.7, 0.3); b.block(1, 16.3, 0.3)
    b.table(10, 5.8, 16, 9.2)
    b.block(3.1, 16.1, 5.8); b.block(2.1, 16.1, 7.4); b.block(1.1, 16.1, 9)
    b.cage(0.2, 12.7, 5.6, 15.8)
    b.hole(19.8)
    b.job('Wash the dishes', 8.5, 3.7)
    b.job('Tidy the fridge', 2.5, 4.5)
    b.job('Set the table', 8.5, 7.5)
    b.prank('plates', true, 'Smash the plates', 'Sweep up the plates', 11.2, 8.2, TABLE, 11.5, 10.6)
    b.prank('tea', true, 'Spill the milk tea', 'Mop up the milk tea', 14.6, 6.8, TABLE, 14.5, 4.5)
    b.prank('plates', true, 'Smash the bowls', 'Sweep up the bowls', 11, 1.3, 3.7, 10.5, 3.6)
    b.prank('flour', false, 'Rip the flour bag', 'Sweep up the flour', 20.8, 14.6, 0, 19.4, 13.6)
  } },
  bedroom: { name: 'bedroom', loot: 3, draw(b) {
    b.cover('bed', 3, 8, 0.2, 14, 7)
    b.block(1.9, 14.1, 0.3); b.block(1, 15.7, 0.3)
    b.solid('wardrobe', 8.5, 0.2, 0.2, 4.4, 2.6)
    b.cover('dresser', 4.5, 17.3, 0.2, 21.8, 2.8)
    b.spot('kid', 16.5, 10)
    b.hole(6.2)
    b.job('Make the bed', 15.5, 5.5)
    b.job('Clean your room', 5.5, 9.5)
    b.prank('toys', false, 'Dump the toy box', 'Pick up the toys', 1.5, 14.6, 0, 3, 13.2)
    b.prank('laundry', false, 'Throw the laundry about', 'Fold the laundry again', 20.6, 14.6, 0, 19.2, 13.4)
  } },
  study: { name: 'study', loot: 3, draw(b) {
    b.solid('shelf', 8, 3.4, 0.2, 11.5, 1.8)
    b.cover('desk', 3.7, 16.4, 0.2, 21.8, 3.2)
    b.block(2.8, 14.8, 0.3); b.block(1.9, 13.2, 0.3); b.block(1, 11.6, 0.3)
    b.hole(1.7)
    b.job('Do your homework', 14.5, 4.5)
    b.job('Dust the books', 8.5, 3.5)
    b.prank('ink', true, 'Spill the ink', 'Scrub out the ink', 17.4, 1.6, 3.7, 14.4, 3.2)
    b.prank('books', false, 'Topple the books', 'Stack the books', 20.6, 14.4, 0, 19.2, 13.4)
  } },
  bath: { name: 'bathroom', loot: 2, draw(b) {
    b.solid('tub', 2.4, 0.2, 0.2, 5.4, 3.6)
    b.cover('dresser', 3.6, 10, 0.2, 14, 2.6)
    b.cover('bench', 2.2, 18.6, 0.2, 21.8, 2.8)
    b.hole(16.6)
    b.job('Scrub the tub', 6.5, 4.5)
    b.job('Wipe the mirror', 12.5, 3.8)
    b.prank('soap', false, 'Squirt the shampoo', 'Wipe up the shampoo', 7.4, 1.4, 0, 8.2, 3)
    b.prank('paper', false, 'Unroll the toilet paper', 'Roll up the paper', 20.6, 14.6, 0, 19.2, 13.4)
  } },
  playroom: { name: 'playroom', loot: 3, draw(b) {
    b.table(8.5, 3.6, 13.5, 7)
    b.block(3.1, 6.9, 3.7); b.block(2.1, 5.3, 3.7); b.block(1.1, 3.7, 3.7)
    b.cover('bench', 2.4, 17.8, 0.2, 21.8, 3)
    b.hole(15.6)
    b.job('Put away the crayons', 15.5, 5.5)
    b.job('Feed the goldfish', 5.5, 8.5)
    b.prank('ink', true, 'Spill the paint', 'Scrub off the paint', 12.4, 4.7, TABLE, 11.4, 2.2)
    b.prank('toys', false, 'Dump the toy box', 'Pick up the toys', 1.6, 14.6, 0, 3, 13.2)
  } },
  laundry: { name: 'laundry room', loot: 2, draw(b) {
    b.solid('washer', 3.7, 0.2, 0.2, 3.7, 3)
    b.solid('washer', 3.7, 3.8, 0.2, 7.3, 3)
    b.block(2.8, 7.4, 0.3); b.block(1.9, 9, 0.3); b.block(1, 10.6, 0.3)
    b.cover('bench', 2.4, 17.8, 0.2, 21.8, 3)
    b.hole(14.8)
    b.job('Do the laundry', 4.5, 4.5)
    b.job('Take out the trash', 17.5, 12.5)
    b.prank('milk', true, 'Tip over the bleach', 'Mop up the bleach', 1.4, 1.6, 3.7, 1.6, 4.4)
    b.prank('laundry', false, 'Throw the laundry about', 'Fold the laundry again', 20.6, 14.6, 0, 19.2, 13.4)
  } },
}

type Cell = Exclude<RoomKind, 'hall'>
interface Layout { name: string; blurb: string; north: Cell[]; south: Cell[]; chores: number[]; time: number; upTo: number }
export const LAYOUTS: Record<MapId, Layout> = {
  cottage: { name: 'Cottage', blurb: '4 rooms', north: ['kitchen', 'living'], south: ['exit', 'bedroom'], chores: [6, 7, 8], time: 300, upTo: 4 },
  house: { name: 'House', blurb: '6 rooms', north: ['living', 'kitchen', 'study'], south: ['exit', 'bath', 'bedroom'], chores: [8, 10, 12], time: 330, upTo: 7 },
  mansion: { name: 'Mansion', blurb: '8 rooms', north: ['living', 'kitchen', 'playroom', 'study'], south: ['exit', 'bath', 'laundry', 'bedroom'], chores: [11, 13, 15], time: 360, upTo: 99 },
}
export const mapFor = (players: number): MapId => (Object.keys(LAYOUTS) as MapId[]).find((m) => players <= LAYOUTS[m].upTo)!

// ---- One house ----

const RADIUS: Record<Walker, number> = { kid: C.kid.radius, cat: C.cat.radius, burglar: C.bodyRadius + 0.05 }

export class House {
  w: number
  d = DEPTH
  rooms: Room[] = []
  walls: Rect[] = []
  doors: Door[] = []
  arches: Rect[] = []
  boxes: Box[] = []
  holes: Hole[] = []
  pranks: Prank[] = []
  jobs: Job[] = []
  sack!: Vec
  window!: Vec & { dz: 1 | -1 }
  spawn!: Vec
  cage!: Rect
  cageOut!: Vec
  kid!: Vec
  basket!: Vec
  /** The fuse box on the hall wall, and where the kid stands to mend it. */
  fuse!: Vec
  fuseSpot!: Vec
  private grids = new Map<Walker, Uint8Array>()
  private doorCells: number[][] = []

  constructor(public id: MapId) {
    const { north, south } = LAYOUTS[id]
    const cols = north.length
    this.w = cols * ROOM_W
    const z1 = ROOM_D, z2 = ROOM_D + HALL
    const doorX: [number, number][] = north.map((_, i) => [i * ROOM_W + 9, i * ROOM_W + 12])
    this.wall('x', 0, 0, this.w)
    this.wall('x', this.d, 0, this.w)
    this.wall('z', 0, 0, this.d)
    this.wall('z', this.w, 0, this.d)
    this.wall('x', z1, 0, this.w, doorX)
    this.wall('x', z2, 0, this.w, doorX)
    this.rooms.push({ kind: 'hall', loot: cols > 2 ? 2 : 1, ...rect(0, z1, this.w, z2) })
    for (const [row, cells] of [[0, north], [1, south]] as const) cells.forEach((kind, i) => {
      const x = i * ROOM_W, top = row ? z2 : 0
      this.rooms.push({ kind, loot: plans[kind].loot, ...rect(x, top, x + ROOM_W, top + ROOM_D) })
      plans[kind].draw(new Pen(this, x, !!row, plans[kind].name))
      this.door('x', row ? z2 : z1, x + 9, (i + row) % 2 === 0)
      if (!i) return
      const a = row ? this.d - 12 : 9
      this.wall('z', x, top, top + ROOM_D, [[a, a + 3]])
      // Living room and kitchen share an open archway. Everything else has a door.
      if (kind === 'kitchen' || cells[i - 1] === 'kitchen' && kind === 'living') this.arches.push(rect(x - 0.12, a, x + 0.12, a + 3))
      else this.door('z', x, a, false)
    })
    for (let i = 0; i < cols; i++) this.hall(i, i * ROOM_W, z1, z2)
    const mid = Math.floor(cols / 2) * ROOM_W + 14.5
    this.fuse = { x: mid, z: z2 - 0.35 }
    this.fuseSpot = { x: mid, z: z2 - 1.5 }
    this.doorCells = this.doors.map((d) => this.cells((p) => gap(p, d) < RADIUS.cat))
  }

  private hall(i: number, x: number, z1: number, z2: number) {
    if (i % 2) this.boxes.push({ kind: 'clock', y0: 0, y1: 8, face: 1, ...rect(x - 0.2, z1 + T, x + 1.8, z1 + 1.8) })
    else this.boxes.push({ kind: 'bench', y0: UNDER, y1: 2.2, face: 1, ...rect(x + 16, z1 + T, x + 21.8, z1 + 1.9) })
    this.holes.push({ x: x + 5.5, z: z2 - 0.3, dz: -1, room: i ? (i === LAYOUTS[this.id].north.length - 1 ? 'hall, east' : 'hall, middle') : 'hall, west' })
    if (i % 2 === 0) this.jobs.push({ label: i ? 'Mop the hall' : 'Sweep the hall', x: x + 6.5, z: z1 + 3.5 })
    else {
      this.jobs.push({ label: 'Wind the clock', x: x + 1.5, z: z1 + 3.4 })
      this.pranks.push({ kind: i % 4 === 1 ? 'vase' : 'plant', loud: i % 4 === 1, does: i % 4 === 1 ? 'Knock over the vase' : 'Tip over the plant', chore: i % 4 === 1 ? 'Clean up the vase' : 'Sweep up the soil', x: x + 17, z: z2 - 1.1, y: 0, mx: x + 17, mz: z2 - 2.4 })
    }
  }

  private wall(axis: 'x' | 'z', line: number, a: number, b: number, gaps: [number, number][] = []) {
    let from = a
    const piece = (p: number, q: number) => this.walls.push(axis === 'x' ? rect(p - T, line - T, q + T, line + T) : rect(line - T, p - T, line + T, q + T))
    for (const [g0, g1] of gaps) { piece(from, g0 - T); from = g1 + T }
    piece(from, b)
  }

  private door(axis: 'x' | 'z', line: number, a: number, startOpen: boolean) {
    this.doors.push({ id: this.doors.length, axis, startOpen, ...(axis === 'x' ? rect(a, line - 0.12, a + 3, line + 0.12) : rect(line - 0.12, a, line + 0.12, a + 3)) })
  }

  roomAt = (p: Vec) => this.rooms.find((q) => inRect(p, q))
  inside = (p: Vec) => inRect(p, rect(0, 0, this.w, this.d))

  // ---- Burglar bodies ----

  /** The highest surface under these feet. */
  groundAt(p: Vec, feet: number): number {
    let g = 0
    for (const b of this.boxes) if (b.y1 > g && b.y1 <= feet + C.stepUp && inRect(p, b, 0.12)) g = b.y1
    return g
  }
  /** Something hangs too low over this spot to stand up. */
  mustDuck = (p: Body) => this.boxes.some((b) => b.y0 > p.y + C.ducked - 0.01 && b.y0 < p.y + C.standing && gap(p, b) < C.bodyRadius - 0.02)
  /** Out of sight: the middle of the body is under low furniture. */
  hidden = (p: Body) => p.y < 0.4 && this.boxes.some((b) => b.y0 === UNDER && inRect(p, b))
  underTable = (p: Body) => this.boxes.some((b) => b.kind === 'table' && p.y < b.y0 && inRect(p, b))
  /** Nothing solid stands on this spot of the floor. */
  clearFloor = (p: Vec) => this.inside(p) && !inRect(p, this.cage) && !this.walls.some((w) => inRect(p, w)) && !this.boxes.some((b) => b.y0 === 0 && inRect(p, b))
  /** How far in under the furniture, for paws that reach under the edge. */
  depthUnder = (p: Vec) => Math.max(0, ...this.boxes.filter((b) => b.y0 === UNDER && inRect(p, b)).map((b) => Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z)))

  /** Slides a burglar sideways through the house at their current height. */
  moveBody(from: Vec & { y?: number }, dx: number, dz: number, low: boolean, open: boolean[]): Vec {
    const p = { x: from.x + dx, z: from.z + dz }
    const feet = from.y ?? 0
    const head = feet + (low ? C.ducked : C.standing)
    for (let i = 0; i < 3; i++) {
      for (const b of this.boxes) if (b.y1 > feet + C.stepUp && b.y0 < head) pushOut(p, C.bodyRadius, b)
      pushOut(p, C.bodyRadius, this.cage)
      for (const d of this.doors) if (!open[d.id]) pushOut(p, C.bodyRadius, d)
      for (const w of this.walls) pushOut(p, C.bodyRadius, w)
    }
    return p
  }

  /** Gravity and landing. Returns the new height and speed, and how fast the burglar hit the ground. */
  fall(p: Body, low: boolean, dt: number): { y: number; vy: number; hit: number } {
    const ground = this.groundAt(p, p.y)
    if (p.y <= ground + 0.001 && p.vy <= 0) return { y: ground, vy: 0, hit: 0 }
    let y = p.y + p.vy * dt - 0.5 * C.gravity * dt * dt
    let vy = p.vy - C.gravity * dt
    const tall = low ? C.ducked : C.standing
    for (const b of this.boxes) if (vy > 0 && b.y0 >= p.y + tall - 0.05 && y + tall > b.y0 && inRect(p, b, 0.1)) { y = Math.max(p.y, b.y0 - tall); vy = 0 }
    if (vy <= 0 && y <= ground) return { y: ground, vy: 0, hit: -vy }
    return { y, vy, hit: 0 }
  }

  /** Moves the kid when a player steers him. He pushes doors open by walking into them. */
  moveKid(from: Vec, dx: number, dz: number): Vec {
    const p = { x: from.x + dx, z: from.z + dz }
    const R = C.kid.radius - 0.05
    for (let i = 0; i < 3; i++) {
      for (const b of this.boxes) pushOut(p, R, b)
      pushOut(p, R, this.cage)
      for (const w of this.walls) pushOut(p, R, w)
    }
    return p
  }

  /** Walls, closed doors and furniture taller than the eye block the view. */
  lineOfSight(a: Vec, b: Vec, open: boolean[], eye = 5): boolean {
    for (const w of this.walls) if (crosses(a, b, w)) return false
    for (const d of this.doors) if (!open[d.id] && crosses(a, b, d)) return false
    for (const s of this.boxes) if (s.y0 === 0 && s.y1 > eye && s.kind !== 'leg' && crosses(a, b, s)) return false
    return true
  }

  // ---- Path finding on a 1 m grid ----

  private cells(test: (p: Vec) => boolean): number[] {
    const out: number[] = []
    for (let c = 0; c < this.w * this.d; c++) if (test(this.centre(c))) out.push(c)
    return out
  }
  /** What stops each walker at floor level. The kid is too tall for the space under tables. */
  private grid(who: Walker): Uint8Array {
    const cached = this.grids.get(who)
    if (cached) return cached
    const blocks: Rect[] = [...this.walls, this.cage, ...this.boxes.filter((b) => who === 'kid' || b.y0 < (who === 'cat' ? 2 : C.standing))]
    const g = new Uint8Array(this.w * this.d)
    for (const c of this.cells((p) => blocks.some((q) => gap(p, q) < RADIUS[who]))) g[c] = 1
    this.grids.set(who, g)
    return g
  }
  /** The cat cannot open doors, so for the cat closed doors are walls. */
  private blocked(who: Walker, open?: boolean[]): Uint8Array {
    const g = this.grid(who)
    if (who !== 'cat' || !open || open.every(Boolean)) return g
    const h = g.slice()
    this.doorCells.forEach((cells, i) => { if (!open[i]) for (const c of cells) h[c] = 1 })
    return h
  }
  private cellOf = (p: Vec) => Math.min(this.d - 1, Math.max(0, Math.floor(p.z))) * this.w + Math.min(this.w - 1, Math.max(0, Math.floor(p.x)))
  private centre = (c: number): Vec => ({ x: (c % this.w) + 0.5, z: Math.floor(c / this.w) + 0.5 })

  /** Nearest open cell, preferring one in the same room so nobody searches on the wrong side of a wall. */
  private freeCell(p: Vec, g: Uint8Array): number {
    const c = this.cellOf(p)
    if (!g[c]) return c
    const room = this.roomAt(p)
    let best = -1, bestD = Infinity
    for (let i = 0; i < g.length; i++) {
      if (g[i]) continue
      const m = this.centre(i)
      const d = dist(p, m) + (room && !inRect(m, room) ? 6 : 0)
      if (d < bestD) { bestD = d; best = i }
    }
    return best
  }

  canStand = (p: Vec, who: Walker) => this.inside(p) && !this.grid(who)[this.cellOf(p)]

  /** Way points from a to b, or to the nearest free spot if b itself is blocked. Empty when there is no way. */
  findPath(a: Vec, b: Vec, who: Walker, open?: boolean[]): Vec[] {
    const g = this.blocked(who, open)
    const start = this.freeCell(a, g), goal = this.freeCell(b, g)
    const goalP = this.centre(goal)
    const cost = new Float32Array(g.length).fill(Infinity)
    const prev = new Int32Array(g.length).fill(-1)
    const heap: [number, number][] = [[0, start]]
    cost[start] = 0
    while (heap.length) {
      const [f, cur] = pop(heap)
      if (cur === goal) break
      if (f > cost[cur] + dist(this.centre(cur), goalP) + 1e-3) continue
      const cx = cur % this.w, cz = Math.floor(cur / this.w)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue
        const x = cx + dx, z = cz + dz
        if (x < 0 || z < 0 || x >= this.w || z >= this.d) continue
        const n = z * this.w + x
        if (g[n] || (dx && dz && (g[cz * this.w + x] || g[z * this.w + cx]))) continue
        const c = cost[cur] + (dx && dz ? 1.414 : 1)
        if (c < cost[n] - 1e-4) { cost[n] = c; prev[n] = cur; push(heap, [c + dist(this.centre(n), goalP), n]) }
      }
    }
    if (cost[goal] === Infinity) return []
    const path: Vec[] = []
    for (let c = goal; c !== -1 && c !== start; c = prev[c]) path.unshift(this.centre(c))
    return path
  }

  /** Can the walker go straight from a to b? */
  clearWalk(a: Vec, b: Vec, who: Walker, open?: boolean[]): boolean {
    const g = this.grid(who)
    const n = Math.ceil(dist(a, b) / 0.4)
    const shut = who === 'cat' && open ? this.doors.filter((d) => !open[d.id]) : []
    for (let i = 1; i <= n; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }
      if (g[this.cellOf(p)] || shut.some((d) => gap(p, d) < RADIUS.cat)) return false
    }
    return true
  }

  /** A random open spot in a room, away from furniture. */
  randomSpot(q: Rect, rng: () => number): Vec {
    const g = this.grid('kid')
    for (let i = 0; i < 200; i++) {
      const p = { x: q.x0 + 1 + rng() * (q.x1 - q.x0 - 2), z: q.z0 + 1 + rng() * (q.z1 - q.z0 - 2) }
      if (!g[this.cellOf(p)]) return p
    }
    return this.centre(this.freeCell({ x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2 }, g))
  }
}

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

// A small binary heap of [priority, cell].
function push(h: [number, number][], item: [number, number]) {
  let i = h.push(item) - 1
  while (i) {
    const up = (i - 1) >> 1
    if (h[up][0] <= h[i][0]) return
    ;[h[up], h[i]] = [h[i], h[up]]
    i = up
  }
}
function pop(h: [number, number][]): [number, number] {
  const top = h[0], last = h.pop()!
  if (!h.length) return top
  h[0] = last
  for (let i = 0; ;) {
    let m = i
    for (const c of [2 * i + 1, 2 * i + 2]) if (c < h.length && h[c][0] < h[m][0]) m = c
    if (m === i) return top
    ;[h[m], h[i]] = [h[i], h[m]]
    i = m
  }
}

const built = new Map<MapId, House>()
/** Houses never change, so every game on the same map shares one. */
export function houseOf(id: MapId): House {
  let h = built.get(id)
  if (!h) built.set(id, (h = new House(id)))
  return h
}
