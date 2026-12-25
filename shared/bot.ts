import { dist, houseOf, type Vec } from './house.ts'
import type { HouseInfo, Input, RoomInfo, SeenLoot, Snap } from './sim.ts'

// A simple honest burglar: fetch small loot from the floor, hide from trouble, fill the sack, leave.
// Used for tests, load checks and filling empty seats. As the kid it does its chores and grabs who it meets.

export interface BotMemory { seq: number; path: Vec[]; goal: Vec | null; tick: number; stuck: number; last: Vec; skip: Map<number, number>; press: boolean; hideUntil: number }
export const newBot = (): BotMemory => ({ seq: 0, path: [], goal: null, tick: 0, stuck: 0, last: { x: 0, z: 0 }, skip: new Map(), press: false, hideUntil: 0 })

export function botInput(s: Snap, room: Pick<RoomInfo, 'you' | 'quota' | 'map'>, loot: SeenLoot[], house: HouseInfo, m: BotMemory): Input {
  m.tick++
  const h = houseOf(room.map)
  const me = s.me
  const input: Input = { seq: ++m.seq, mx: 0, mz: 0, yaw: 0, crouch: false, jump: false, use: false, pocket: -1 }
  if (s.phase === 'night' && me.status === 'eaten') { input.use = true; return input }
  if (s.phase !== 'night' || (me.status !== 'free' && me.status !== 'kid')) return input
  const tapUse = () => { input.use = m.press = !m.press; return input }
  const doors = s.doors
  const kid = me.status === 'kid'
  const danger = (at: Vec, range: number) =>
    (dist(s.kid, at) < range && s.kid.act !== 'resting' && h.lineOfSight(s.kid, at, doors)) || (s.cat.st === 'hunting' && dist(s.cat, at) < range + 3)

  if (me.hole !== null) {
    if (danger(me, 9)) m.hideUntil = m.tick + 30
    return m.tick > m.hideUntil ? tapUse() : input
  }

  let goal: Vec, act: string, id: number | null = null
  if (kid) {
    const prey = s.players.filter((p) => p.status === 'free' && dist(p, me) < 11 && h.lineOfSight(me, p, doors)).sort((a, b) => dist(me, a) - dist(me, b))[0]
    const job = house.chores.filter((c) => !c.done).sort((a, b) => dist(me, a) - dist(me, b))[0]
    if (prey) { goal = prey; act = 'catch' }
    else if (job) { goal = job; act = 'job'; id = job.id }
    else { const r = h.rooms[Math.floor(m.tick / 200) % h.rooms.length]; goal = { x: r.x0 + 6, z: r.z0 + 3 }; act = 'none' }
    if (m.tick % 260 === 20) input.pocket = Math.floor(m.tick / 260) % 4
  } else {
    const holes = h.holes.map((o, i) => ({ ...o, i })).sort((a, b) => dist(me, a) - dist(me, b))
    const nearestCage = { x: h.cage.x1, z: (h.cage.z0 + h.cage.z1) / 2 }
    const caged = s.players.some((p) => p.status === 'caged')
    const trapped = house.traps.find((t) => t.who && t.who !== room.you && dist(t, me) < 9)
    const leave = me.held === null && ((me.sack >= room.quota && !caged) || s.time < 45)
    if (danger(me, 8) && dist(me, holes[0]) < 13 && dist(me, holes[0]) < dist(s.kid, holes[0]) + 2) { goal = holes[0]; act = 'enter'; id = holes[0].i; m.hideUntil = m.tick + 60 }
    else if (me.held !== null) { goal = h.sack; act = 'stash' }
    else if (leave) { goal = h.window; act = 'escape' }
    else if (trapped) { goal = trapped; act = 'lift'; id = trapped.id }
    else if (caged && !danger(h.cageOut, 12)) { goal = nearestCage; act = 'free' }
    else {
      const l = loot
        .filter((o) => !o.big && o.kind !== 'toy' && !o.by.length && o.y < 0.5 && !(dist(s.kid, o) < 9 && s.kid.act !== 'resting') && (m.skip.get(o.id) ?? 0) < m.tick)
        .sort((a, b) => dist(me, a) + (hash(room.you + a.id) % 12) - dist(me, b) - (hash(room.you + b.id) % 12))[0]
      if (l) { goal = l; act = 'grab'; id = l.id }
      else { goal = { x: h.sack.x - 2, z: h.sack.z + h.window.dz * 1.5 }; act = 'none' }
    }
  }

  const who = kid ? 'kid' : 'burglar'
  const near = dist(me, goal) < (act === 'stash' ? 2.2 : act === 'catch' ? 0.5 : 1.3)
  if (!near) {
    if (!m.goal || dist(m.goal, goal) > 0.5 || !m.path.length || m.tick % 40 === 0) { m.path = h.findPath(me, goal, who); m.goal = { x: goal.x, z: goal.z } }
    while (m.path.length > 1 && (dist(me, m.path[0]) < 0.4 || h.clearWalk(me, m.path[1], who))) m.path.shift()
  }
  const to = near ? goal : (m.path[0] ?? goal)
  const d = dist(me, to) || 1
  input.yaw = Math.atan2(to.x - me.x, to.z - me.z)

  const t = me.target
  if (t && t.act === act && (id === null || t.id === id)) {
    if (act === 'catch') input.use = true
    else if (t.hold) { input.use = true; return input } else return tapUse()
  }
  if (t?.act === 'open') return tapUse()
  if (act !== 'none' || !near) {
    const k = s.meter < 55 || danger(me, 9) || kid ? 1 : 0.6
    input.mx = ((to.x - me.x) / d) * k
    input.mz = ((to.z - me.z) / d) * k
    // Hop over traps in the way.
    const ahead = { x: me.x + input.mx * 0.9, z: me.z + input.mz * 0.9 }
    input.jump = !kid && house.traps.some((o) => !o.who && dist(o, ahead) < 1.1)
  }
  // Wriggle free, or give up on an item that cannot be reached.
  m.stuck = dist(me, m.last) < 0.03 && me.mul > 0 && (input.mx || input.mz) ? m.stuck + 1 : 0
  m.last = { x: me.x, z: me.z }
  if (m.stuck > 20) {
    const a = m.tick * 0.7
    input.mx = Math.sin(a)
    input.mz = Math.cos(a)
    if (m.stuck > 60) { if (id !== null && act === 'grab') m.skip.set(id, m.tick + 600); m.stuck = 0; m.path = [] }
  }
  return input
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
