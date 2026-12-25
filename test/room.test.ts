import { Client, type Room } from '@colyseus/sdk'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { HeistRoom } from '../server/room.ts'
import type { RoomInfo, Snap } from '../shared/sim.ts'

process.env.PORT = '25679'
const { hits, listen, realIp, server } = await import('../server/app.ts')
const { cleanName, readInput } = await import('../server/room.ts')
const { matchMaker } = await import('colyseus')

const url = 'http://localhost:25679'
beforeAll(async () => { await listen(25679) })
beforeEach(() => hits.clear())
afterAll(async () => { await server.gracefullyShutdown(false) })

let n = 0
const newKey = () => `test-key-${String(++n).padStart(12, '0')}`
interface Seat { room: Room; key: string; info: () => RoomInfo; snap: () => Snap }

function watch(room: Room, key: string): Seat {
  let info: RoomInfo, snap: Snap
  room.reconnection.enabled = false
  room.onMessage('room', (m) => (info = m))
  room.onMessage('s', (m) => (snap = m))
  room.onMessage('loot', () => {})
  return { room, key, info: () => info, snap: () => snap }
}
const create = async (name = 'Ann') => { const key = newKey(); return watch(await new Client(url).create('heist', { name, key }), key) }
const join = async (code: string, name = 'Bob', key = newKey()) => watch(await new Client(url).joinById(code, { name, key }), key)
const until = async (ok: () => unknown, ms = 3000) => {
  const end = Date.now() + ms
  while (!(() => { try { return ok() } catch { return false } })()) {
    if (Date.now() > end) throw new Error('timed out waiting for: ' + ok)
    await new Promise((r) => setTimeout(r, 15))
  }
}
const inside = (s: Seat) => matchMaker.getLocalRoomById(s.room.roomId) as unknown as HeistRoom

describe('room', () => {
  it('is created with a 4 letter code and joined by it', async () => {
    const a = await create()
    expect(a.room.roomId).toMatch(/^[A-HJ-NP-Z]{4}$/)
    const b = await join(a.room.roomId)
    await until(() => a.info().players.length === 2 && b.info().players.length === 2)
    expect(a.info().host).toBe(a.info().you)
    expect(b.info().host).toBe(a.info().you)
  })
  it('rejects a wrong code and an empty name', async () => {
    await expect(join('ZZZZ')).rejects.toThrow()
    const a = await create()
    await expect(join(a.room.roomId, '  ')).rejects.toThrow('Enter a name')
  })
  it('turns away the 11th player', async () => {
    const a = await create()
    for (let i = 0; i < 9; i++) await join(a.room.roomId, `P${i}`)
    await expect(join(a.room.roomId, 'Late')).rejects.toThrow('full')
  })
  it('lets only the host start, and moves players', async () => {
    const a = await create()
    const b = await join(a.room.roomId)
    b.room.send('start')
    await new Promise((r) => setTimeout(r, 150))
    expect(a.info().phase).toBe('lobby')
    a.room.send('start')
    await until(() => a.info().phase === 'night' && a.snap().phase === 'night')
    const x = a.snap().me.x
    for (let seq = 1; seq <= 10; seq++) a.room.send('in', { seq, mx: 1, mz: 0, yaw: 0, crouch: false, use: false, pocket: -1 })
    await until(() => a.snap().ack === 10)
    expect(a.snap().me.x).toBeGreaterThan(x + 1)
  })
  it('lets only the host choose the house, traps and kid, and only valid ones', async () => {
    const a = await create()
    const b = await join(a.room.roomId)
    b.room.send('setup', { map: 'mansion' })
    a.room.send('setup', { map: 'toString', traps: 'constructor', mode: 7 })
    a.room.send('setup', null)
    await new Promise((r) => setTimeout(r, 200))
    expect(a.info()).toMatchObject({ map: 'cottage', mapPick: 'auto', trapLevel: 'normal', mode: 'computer' })
    a.room.send('setup', { map: 'house', traps: 'many', mode: 'turns' })
    await until(() => b.info().map === 'house' && b.info().trapLevel === 'many' && b.info().mode === 'turns')
    a.room.send('start')
    await until(() => b.info().phase === 'night')
    a.room.send('setup', { map: 'cottage' })
    await new Promise((r) => setTimeout(r, 200))
    expect(b.info().map).toBe('house')
    expect(inside(a).game.house.id).toBe('house')
  })
  it('gives a returning player the same burglar, and hands over the host role', async () => {
    const a = await create()
    const b = await join(a.room.roomId)
    a.room.send('start')
    await until(() => a.info().phase === 'night')
    const you = a.info().you
    await a.room.leave(false)
    await until(() => b.info().host === b.info().you)
    expect(b.info().players.find((p) => p.id === you)!.connected).toBe(false)
    const again = await join(a.room.roomId, 'Ann', a.key)
    await until(() => again.info()?.you === you && again.info().players.every((p) => p.connected) && again.snap())
    expect(again.snap().me.status).toBe('free')
  })
  it('moves the burglar to a second tab with the same key and closes the first', async () => {
    const a = await create()
    let closed = 0
    a.room.onLeave((code) => (closed = code))
    const again = await join(a.room.roomId, 'Ann', a.key)
    await until(() => closed)
    await until(() => again.info().players.length === 1 && again.info().players[0].connected)
  })
  it('returns to the lobby when too few players remain', async () => {
    const a = await create()
    const b = await join(a.room.roomId)
    a.room.send('start')
    await until(() => b.info().phase === 'night')
    a.room.send('quit')
    await until(() => b.info().phase === 'lobby' && b.info().players.length === 1)
  })
  it('never tells others about pockets or the sack', async () => {
    const a = await create()
    const b = await join(a.room.roomId)
    a.room.send('start')
    await until(() => b.info().phase === 'night')
    const g = inside(a).game
    const p = g.players.find((q) => q.id === a.info().you)!
    g.loot[0].at = 'pocket'
    g.loot[0].value = 7777
    p.pockets[0] = 0
    await until(() => a.snap().me.pockets[0]?.value === 7777)
    expect(JSON.stringify([b.snap(), b.info()])).not.toContain('7777')
  })
  it('ignores bad input, then disconnects a persistent sender', async () => {
    const a = await create()
    let closed = 0
    a.room.onLeave((code) => (closed = code))
    a.room.send('in', { seq: 1, mx: 99, mz: 0, yaw: 0, pocket: -1 })
    await new Promise((r) => setTimeout(r, 150))
    expect(closed).toBe(0)
    for (let i = 0; i < 25; i++) a.room.send('in', 'junk')
    await until(() => closed)
  })
})

describe('reveal', () => {
  it('stays up for the last player when the other one leaves', async () => {
    const a = await create()
    const b = await join(a.room.roomId)
    a.room.send('start')
    await until(() => b.info().phase === 'night')
    inside(a).game.time = 0
    await until(() => b.info().phase === 'end')
    a.room.send('quit')
    await until(() => b.info().players.length === 1)
    expect(b.info().phase).toBe('end')
    expect(b.info().reveal!.rows).toHaveLength(2)
    b.room.send('start')
    await until(() => b.info().phase === 'lobby')
  })
  it('closes only the broken room when the rules crash', async () => {
    const a = await create(), b = await create()
    let closed = 0
    a.room.onLeave((code) => (closed = code))
    inside(a).game.players = null as any
    await until(() => closed)
    b.room.send('start')
    await until(() => b.info().phase === 'lobby')
  })
})

describe('input checks', () => {
  it('trusts address headers only from a local proxy, and only its own entry', () => {
    expect(realIp('203.0.113.9', '1.1.1.1')).toBe('203.0.113.9')
    expect(realIp('127.0.0.1', '1.1.1.1, 198.51.100.7')).toBe('198.51.100.7')
    expect(realIp('::1', undefined)).toBe('::1')
  })
  it('limits room creation per address, whatever headers a script sends', async () => {
    const codes: number[] = []
    for (let i = 0; i < 32; i++) {
      const r = await fetch(`${url}/matchmake/create/heist`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': `9.9.9.${i}` }, body: JSON.stringify({ name: 'x', key: newKey() }) })
      codes.push(r.status)
    }
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(10)
  })
  it('cleans names', () => {
    expect(cleanName('  A\u0000 very\n long name  ')).toBe('A very long')
    expect(cleanName(5)).toBe('')
  })
  it('refuses numbers out of range', () => {
    const ok = { seq: 1, mx: 0, mz: 0, yaw: 0, crouch: false, jump: false, use: false, pocket: -1 }
    expect(readInput(ok)).toEqual(ok)
    for (const bad of [{ mx: 2 }, { mz: NaN }, { yaw: Infinity }, { pocket: 4 }, { pocket: 0.5 }, { seq: '1' }]) expect(readInput({ ...ok, ...bad })).toBe(null)
  })
})
