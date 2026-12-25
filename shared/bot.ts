import { HOUSE, clearWalk, dist, findPath, type Vec } from './house.ts'
import type { Input, RoomInfo, SeenLoot, Snap } from './sim.ts'

// A simple honest burglar: fetch small loot, fill the sack, leave.
// Used for tests, load checks and playing alone.

export interface BotMemory { seq: number; path: Vec[]; goal: Vec | null; tick: number; stuck: number; last: Vec; skip: Map<number, number>; press: boolean }
export const newBot = (): BotMemory => ({ seq: 0, path: [], goal: null, tick: 0, stuck: 0, last: { x: 0, z: 0 }, skip: new Map(), press: false })

export function botInput(s: Snap, room: Pick<RoomInfo, 'you' | 'quota' | 'extra'>, loot: SeenLoot[], m: BotMemory): Input {
  m.tick++
  const me = s.me
  const input: Input = { seq: ++m.seq, mx: 0, mz: 0, yaw: 0, crouch: false, use: false, pocket: -1 }
  if (s.phase !== 'night' || me.status !== 'free') return input

  const caged = s.players.some((p) => p.status === 'caged')
  const calm = s.giant.st === 'asleep'
  const leave = me.held === null && ((me.sack >= room.quota && !caged) || s.time < 45)
  let goal: Vec, act: string, id: number | null = null
  if (me.held !== null) { goal = HOUSE.sack; act = 'stash' }
  else if (leave) { goal = HOUSE.window; act = 'escape' }
  else if (caged && calm) { goal = { x: 40.5, z: 5.8 }; act = 'free' }
  else {
    const l = loot
      .filter((o) => !o.big && !o.by.length && (m.skip.get(o.id) ?? 0) < m.tick)
      .sort((a, b) => dist(me, a) + (hash(room.you + a.id) % 12) - dist(me, b) - (hash(room.you + b.id) % 12))[0]
    if (l) { goal = l; act = 'grab'; id = l.id }
    else { goal = { x: HOUSE.sack.x + 1.6, z: HOUSE.sack.z - 1 }; act = 'none' }
  }

  // Look at the goal when close, otherwise at the next way point.
  const near = dist(me, goal) < (act === 'stash' ? 2.2 : 1.4)
  if (!near) {
    if (!m.goal || dist(m.goal, goal) > 0.5 || !m.path.length || m.tick % 40 === 0) { m.path = findPath(me, goal, 'burglar', room.extra); m.goal = { ...goal } }
    while (m.path.length > 1 && (dist(me, m.path[0]) < 0.4 || clearWalk(me, m.path[1], 'burglar', room.extra))) m.path.shift()
  }
  const to = near ? goal : (m.path[0] ?? goal)
  const d = dist(me, to) || 1
  input.yaw = Math.atan2(to.x - me.x, to.z - me.z)

  const t = me.target
  if (t && t.act === act && (id === null || t.id === id)) {
    input.use = t.hold ? true : (m.press = !m.press)
    return input
  }
  if (t?.act === 'open') {
    input.use = m.press = !m.press
    return input
  }
  if (act !== 'none' || !near) {
    const hurry = s.giant.st === 'awake' || s.meter < 60
    const k = hurry ? 1 : 0.6
    input.mx = ((to.x - me.x) / d) * k
    input.mz = ((to.z - me.z) / d) * k
  }
  // Wriggle free, or give up on an item that cannot be reached.
  m.stuck = dist(me, m.last) < 0.03 && (input.mx || input.mz) ? m.stuck + 1 : 0
  m.last = { x: me.x, z: me.z }
  if (m.stuck > 20) {
    const a = m.tick * 0.7
    input.mx = Math.sin(a)
    input.mz = Math.cos(a)
    if (m.stuck > 60) { if (id !== null) m.skip.set(id, m.tick + 600); m.stuck = 0; m.path = [] }
  }
  return input
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
