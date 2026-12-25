import { Client, type Room } from '@colyseus/sdk'
import { C } from '../shared/constants.ts'
import type { Fx, HouseInfo, Input, RoomInfo, SeenLoot, Snap } from '../shared/sim.ts'

const endpoint = import.meta.env.DEV ? `${location.protocol}//${location.hostname}:2567` : location.origin

// Storage can be blocked in private tabs. The game still works, only rejoining after a reload is lost.
const memory = new Map<string, string>()
export const store = {
  get: (k: string) => { try { return localStorage.getItem(k) ?? memory.get(k) ?? null } catch { return memory.get(k) ?? null } },
  set: (k: string, v: string) => { memory.set(k, v); try { localStorage.setItem(k, v) } catch { /* kept in memory */ } },
}

function playerKey(): string {
  let key = store.get('bb-key')
  if (!key) {
    key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
    store.set('bb-key', key)
  }
  return key
}

export interface TimedSnap { at: number; s: Snap }

/** The connection to one room. Reconnects by joining again with the same private key. */
export class Net {
  room: Room | null = null
  info: RoomInfo | null = null
  loot: SeenLoot[] = []
  house: HouseInfo = { chores: [], traps: [], pranked: [] }
  snaps: TimedSnap[] = []
  fx: Fx[] = []
  offset = 0
  status: 'off' | 'on' | 'lost' = 'off'
  onInfo = (_: RoomInfo) => {}
  onSnap = (_: Snap) => {}
  onStatus = (_: string) => {}
  onVoice = (_: { url: string; token: string } | null) => {}

  private client = new Client(endpoint)
  private name = ''
  private code = ''
  private lastSeen = 0

  constructor() {
    setInterval(() => this.watchdog(), 1000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.lastSeen = Math.min(this.lastSeen, performance.now() - 2000) })
  }

  async create(name: string) {
    this.name = name
    this.attach(await this.client.create('heist', { name, key: playerKey() }))
  }

  async join(code: string, name: string) {
    this.name = name
    this.attach(await this.client.joinById(code.toUpperCase(), { name, key: playerKey() }))
  }

  /** The room this phone was in moments ago, if the page was reloaded mid-game. */
  static recent(): { code: string; name: string } | null {
    try {
      const last = JSON.parse(store.get('bb-last') ?? 'null')
      return last && Date.now() - last.t < C.rejoinWindow * 1000 ? last : null
    } catch { return null }
  }

  send(type: string, data?: unknown) {
    if (this.status === 'on') this.room?.send(type, data)
  }
  input(i: Input) { this.send('in', i) }

  quit() {
    const room = this.room
    this.send('quit')
    this.forget()
    setTimeout(() => room?.leave().catch(() => {}), 200)
  }

  private forget() {
    this.status = 'off'
    this.room = null
    this.info = null
    this.snaps = []
    this.loot = []
    store.set('bb-last', 'null')
  }

  private attach(room: Room) {
    this.room = room
    this.code = room.roomId
    this.status = 'on'
    this.snaps = []
    this.lastSeen = performance.now()
    room.reconnection.enabled = false
    const mine = (fn: (m: any) => void) => (m: any) => { if (this.room === room) fn(m) }
    room.onMessage('room', mine((m: RoomInfo) => { this.info = m; this.onInfo(m) }))
    room.onMessage('loot', mine((m: SeenLoot[]) => { this.loot = m }))
    room.onMessage('house', mine((m: HouseInfo) => { this.house = m }))
    room.onMessage('voice', mine((m) => this.onVoice(m)))
    room.onMessage('s', mine((s: Snap) => {
      const now = performance.now()
      this.lastSeen = now
      const ahead = s.t - now / 1000
      this.offset = this.snaps.length ? this.offset + (ahead - this.offset) * 0.08 : ahead
      this.snaps.push({ at: now, s })
      if (this.snaps.length > 12) this.snaps.shift()
      this.fx.push(...s.fx)
      if (this.fx.length > 40) this.fx.splice(0, this.fx.length - 40)
      this.onSnap(s)
    }))
    room.onError(() => {})
    room.onLeave((code) => { if (this.room === room) this.lost(code) })
    this.onStatus('')
  }

  private lost(code: number) {
    if (this.status !== 'on') return
    if (code === 4409) { this.forget(); return this.onStatus('This game was opened in another tab.') }
    if (code === 4400) { this.forget(); return this.onStatus('Disconnected by the server.') }
    this.status = 'lost'
    this.onStatus('Reconnecting…')
    this.retry(Date.now() + C.rejoinWindow * 1000, 300)
  }

  private async retry(until: number, wait: number) {
    if (this.status !== 'lost') return
    try {
      const room = await this.client.joinById(this.code, { name: this.name, key: playerKey() })
      if (this.status !== 'lost') return void room.leave()
      this.attach(room)
    } catch (e: any) {
      if (this.status !== 'lost') return
      // A refused join is final. Anything else is a network problem worth retrying.
      if (Date.now() > until || (typeof e?.code === 'number' && e.code >= 520 && e.code <= 526) || e?.code === 4403) {
        this.forget()
        return this.onStatus('That game is over.')
      }
      setTimeout(() => this.retry(until, Math.min(wait * 1.6, 4000)), wait)
    }
  }

  private watchdog() {
    if (this.status !== 'on' || !this.room) return
    store.set('bb-last', JSON.stringify({ code: this.code, name: this.name, t: Date.now() }))
    if (document.hidden || performance.now() - this.lastSeen < 5000) return
    const dead = this.room
    this.lost(1006)
    dead.leave(false).catch(() => {})
  }
}
