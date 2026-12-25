// Fills a room with bots:  npm run bots -- CODE 4 [http://localhost:2567]
import { Client } from '@colyseus/sdk'
import { botInput, newBot } from '../shared/bot.ts'
import type { HouseInfo, RoomInfo, SeenLoot, Snap } from '../shared/sim.ts'

const [code, count = '3', url = 'http://localhost:2567'] = process.argv.slice(2)
if (!code) { console.error('Usage: npm run bots -- CODE [how many] [server address]'); process.exit(1) }
const NAMES = ['Grabby', 'Sly Sue', 'Butters', 'Tiptoe', 'Fingers', 'Oops', 'Shifty', 'Mumbles', 'Lefty']

let bytes = 0, snaps = 0
for (let i = 0; i < Math.min(9, Number(count)); i++) {
  const room = await new Client(url).joinById(code.toUpperCase(), { name: NAMES[i], key: `bot-${i}-${Math.random().toString(36).slice(2)}-${Date.now()}` })
  const mind = newBot()
  let info: RoomInfo | null = null, loot: SeenLoot[] = [], house: HouseInfo = { chores: [], traps: [], pranked: [] }
  room.reconnection.enabled = false
  room.onMessage('room', (m) => (info = m))
  room.onMessage('loot', (m) => (loot = m))
  room.onMessage('house', (m) => (house = m))
  room.onMessage('s', (s: Snap) => {
    if (i === 0) { snaps++; bytes += JSON.stringify(s).length }
    if (info) room.send('in', botInput(s, info, loot, house, mind))
  })
  room.onLeave((c) => { console.log(`${NAMES[i]} left (${c})`); if (i === 0) process.exit(0) })
}
console.log(`${count} bots joined ${code}`)
setInterval(() => { console.log(`snapshots per second: ${snaps / 5}, about ${Math.round(bytes / 5120)} kB/s each before packing`); snaps = bytes = 0 }, 5000)
