import { Room, ServerError, type Client } from 'colyseus'
import { randomInt } from 'node:crypto'
import { C } from '../shared/constants.ts'
import { LAYOUTS, mapFor } from '../shared/house.ts'
import { TRAPS, WHEEL, active, addPlayer, createGame, dropPlayer, houseInfo, lootInView, removePlayer, returnPlayer, startMatch, startNight, step, toLobby, viewFor, type Input, type RoomInfo } from '../shared/sim.ts'
import { voiceReady, voiceTicket } from './voice.ts'

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const codes = new Set<string>()
const MIN_PLAYERS = Number(process.env.MIN_PLAYERS) || C.minPlayers

function newCode(): string {
  for (;;) {
    const code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
    if (!codes.has(code)) { codes.add(code); return code }
  }
}

export const cleanName = (v: unknown): string =>
  typeof v === 'string' ? [...v.normalize('NFC').replace(/[\p{C}\p{Z}]+/gu, ' ').trim()].slice(0, 12).join('').trim() : ''

const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

export function readInput(m: any): Input | null {
  if (!m || typeof m !== 'object') return null
  if (!num(m.seq, 0, 2 ** 40) || !num(m.mx, -1, 1) || !num(m.mz, -1, 1) || !num(m.yaw, -1e4, 1e4) || !(num(m.pocket, -1, TRAPS.length - 1) || m.pocket === WHEEL.next || m.pocket === WHEEL.prev) || !Number.isInteger(m.pocket)) return null
  return { seq: m.seq, mx: m.mx, mz: m.mz, yaw: m.yaw, crouch: m.crouch === true, jump: m.jump === true, use: m.use === true, pocket: m.pocket }
}

interface Seat { key: string; id: string; client: Client | null; queue: Input[]; bad: number; timer: { clear(): void } | null }

export class HeistRoom extends Room {
  // Room for a returning player's new connection while their old one is still closing.
  maxClients = C.maxPlayers * 2
  autoDispose = false
  patchRate = null
  maxMessagesPerSecond = 80

  game = createGame()
  seats: Seat[] = []
  hostId = ''
  nextId = 1
  sentRoom = -1
  sentLoot = -1
  sentHouse = -1
  empty: { clear(): void } | null = null

  onCreate() {
    this.roomId = newCode()
    this.setPrivate(true)
    this.closeIfEmpty()
    this.onMessage('in', (client, m) => {
      const seat = this.seatOf(client)
      if (!seat) return
      const input = readInput(m)
      if (!input) return this.badMessage(seat, client)
      if (seat.queue.length < 10) seat.queue.push(input)
    })
    this.onMessage('talk', (client, level) => {
      const seat = this.seatOf(client)
      const p = seat && this.game.players.find((q) => q.id === seat.id)
      if (p && num(level, -100, 100)) p.voice = Math.min(1, Math.max(0, level as number))
    })
    this.onMessage('start', (client) => {
      if (!this.isHost(client)) return
      const g = this.game
      if (g.phase === 'lobby' && active(g).filter((p) => p.connected).length >= MIN_PLAYERS) startMatch(g)
      else if (g.phase === 'reveal') this.tooFew() ? toLobby(g) : startNight(g)
      else if (g.phase === 'end') toLobby(g)
    })
    this.onMessage('setup', (client, m) => {
      const g = this.game
      if (!this.isHost(client) || g.phase !== 'lobby' || !m || typeof m !== 'object') return
      if (m.mode === 'computer' || m.mode === 'turns') g.mode = m.mode
      if (m.map === 'auto' || Object.hasOwn(LAYOUTS, m.map ?? '')) g.mapPick = m.map
      if (Object.hasOwn(C.trap.level, m.traps ?? '')) g.trapLevel = m.traps
      g.roomVersion++
    })
    this.onMessage('quit', (client) => {
      const seat = this.seatOf(client)
      if (seat) this.expire(seat)
      client.leave()
    })
    this.onMessage('voice', async (client) => {
      const seat = this.seatOf(client)
      if (!seat) return
      try {
        client.send('voice', await voiceTicket(this.roomId, seat.id))
      } catch (e) {
        console.error('voice ticket failed', e)
        client.send('voice', null)
      }
    })
    this.onMessage('*', (client) => { const seat = this.seatOf(client); if (seat) this.badMessage(seat, client) })
    // Timers drift, on Windows by more than 10%. Counting real time keeps the game at its true speed.
    let last = performance.now(), owed = 0
    this.setSimulationInterval(() => {
      const now = performance.now()
      owed = Math.min(owed + (now - last) / 1000, 0.5)
      last = now
      for (; owed >= C.tick; owed -= C.tick) this.tick()
    }, 10)
  }

  onJoin(client: Client, options: any) {
    const key = typeof options?.key === 'string' && options.key.length >= 16 && options.key.length <= 64 ? options.key : ''
    if (!key) throw new ServerError(4400, 'Bad request')
    let seat = this.seats.find((s) => s.key === key)
    const known = seat && this.game.players.find((p) => p.id === seat!.id)
    if (seat && known) {
      if (known.gone && active(this.game).length >= C.maxPlayers) throw new ServerError(4403, 'Room is full')
      const old = seat.client
      seat.client = client
      seat.queue = []
      seat.timer?.clear()
      seat.timer = null
      returnPlayer(this.game, seat.id)
      old?.leave(4409, 'Opened somewhere else')
    } else {
      const name = cleanName(options.name)
      if (!name) throw new ServerError(4401, 'Enter a name')
      if (active(this.game).length >= C.maxPlayers) throw new ServerError(4403, 'Room is full')
      this.seats = this.seats.filter((s) => s !== seat)
      seat = { key, id: `p${this.nextId++}`, client, queue: [], bad: 0, timer: null }
      this.seats.push(seat)
      addPlayer(this.game, seat.id, name)
    }
    this.empty?.clear()
    this.empty = null
    this.pickHost()
    this.game.roomVersion++
    this.game.lootVersion++
    this.game.houseVersion++
  }

  onLeave(client: Client) {
    const seat = this.seatOf(client)
    if (!seat) return
    seat.client = null
    seat.queue = []
    dropPlayer(this.game, seat.id)
    seat.timer = this.clock.setTimeout(() => this.expire(seat), C.rejoinWindow * 1000)
    this.pickHost()
    this.closeIfEmpty()
  }

  /** A bug in one room must not take the whole server down with it. */
  onUncaughtException(err: Error, where: string) {
    if (err.cause instanceof ServerError) return
    console.error(`room ${this.roomId}, ${where}:`, err)
    if (where === 'setTimestep') this.disconnect()
  }

  onDispose() {
    codes.delete(this.roomId)
  }

  private seatOf = (client: Client) => this.seats.find((s) => s.client === client)
  private isHost = (client: Client) => this.seatOf(client)?.id === this.hostId

  private badMessage(seat: Seat, client: Client) {
    if (++seat.bad > 20) client.leave(4400, 'Too many bad messages')
  }

  /** Out for this night. Their seat stays, so money is waiting if they return. */
  private expire(seat: Seat) {
    seat.timer?.clear()
    seat.timer = null
    seat.client = null
    removePlayer(this.game, seat.id)
    this.seats = this.seats.filter((s) => this.game.players.some((p) => p.id === s.id))
    this.pickHost()
    // During a reveal the remaining player gets to read it first. See tick().
    if (this.game.phase === 'night' && this.tooFew()) toLobby(this.game)
    this.closeIfEmpty()
  }

  private tooFew = () => active(this.game).length < MIN_PLAYERS

  private pickHost() {
    const here = active(this.game).filter((p) => p.connected)
    if (!here.some((p) => p.id === this.hostId) && here[0]) this.hostId = here[0].id
    this.game.roomVersion++
  }

  private closeIfEmpty() {
    if (this.empty || this.seats.some((s) => s.client)) return
    this.empty = this.clock.setTimeout(() => this.disconnect(), C.rejoinWindow * 1000)
  }

  private tick() {
    const g = this.game
    // One input per tick keeps everyone at the same speed. A backlog after a hiccup is worked off gently.
    for (const s of this.seats) {
      const p = g.players.find((q) => q.id === s.id)
      if (!p) continue
      if (s.queue.length > 4) {
        const [a, b] = s.queue.splice(0, 2)
        p.input = { ...b, mx: (a.mx + b.mx) / 2, mz: (a.mz + b.mz) / 2, use: a.use || b.use, jump: a.jump || b.jump, pocket: a.pocket >= 0 ? a.pocket : b.pocket }
      } else p.input = s.queue.shift() ?? null
    }
    if (g.phase === 'reveal' && g.revealT <= C.tick && this.tooFew()) toLobby(g)
    step(g, C.tick)

    const roomChanged = g.roomVersion !== this.sentRoom
    const loot = g.lootVersion !== this.sentLoot ? lootInView(g) : null
    const house = g.houseVersion !== this.sentHouse ? houseInfo(g) : null
    this.sentHouse = g.houseVersion
    this.sentRoom = g.roomVersion
    this.sentLoot = g.lootVersion
    for (const s of this.seats) {
      const p = g.players.find((q) => q.id === s.id)
      if (!s.client || !p) continue
      if (roomChanged) s.client.send('room', this.info(s.id))
      if (loot) s.client.send('loot', loot)
      if (house) s.client.send('house', house)
      s.client.send('s', viewFor(g, p))
    }
    g.fx = []
  }

  private info(you: string): RoomInfo {
    const g = this.game
    return {
      code: this.roomId, you, host: this.hostId, phase: g.phase, mode: g.mode, night: g.night, nights: g.nights, quota: g.quota, map: g.phase !== 'lobby' ? g.house.id : g.mapPick === 'auto' ? mapFor(Math.max(2, active(g).length)) : g.mapPick, mapPick: g.mapPick, trapLevel: g.trapLevel, minPlayers: MIN_PLAYERS, voice: voiceReady,
      players: active(g).map(({ id, name, color, money, connected, status }) => ({ id, name, color, money, connected, status })),
      reveal: g.reveal,
    }
  }
}
