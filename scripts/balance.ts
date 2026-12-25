// Plays many bot nights as fast as possible and prints how they end. For tuning shared/constants.ts.
//   npx tsx scripts/balance.ts [nights] [computer|turns]
import { botInput, newBot } from '../shared/bot.ts'
import { C } from '../shared/constants.ts'
import { addPlayer, createGame, houseInfo, lootInView, startMatch, step, viewFor, type Mode } from '../shared/sim.ts'

const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const nights = Number(process.argv[2] ?? 6)
const mode = (process.argv[3] ?? 'computer') as Mode
for (const n of [2, 4, 7, 10]) {
  let map = '', won = 0, left = 0, slowest = 0
  const count: Record<string, number> = {}
  for (let seed = 1; seed <= nights; seed++) {
    const g = createGame(seeded(seed * 97))
    g.mode = mode
    for (let i = 0; i < n; i++) addPlayer(g, `p${i}`, `P${i}`)
    startMatch(g)
    map = g.house.id
    const minds = g.players.map(newBot)
    while (g.phase === 'night') {
      const loot = lootInView(g), house = houseInfo(g)
      g.players.forEach((p, k) => (p.input = botInput(viewFor(g, p), { you: p.id, quota: g.quota, map: g.house.id }, loot, house, minds[k])))
      g.fx = []
      const t = performance.now()
      step(g, C.tick)
      slowest = Math.max(slowest, performance.now() - t)
      for (const f of g.fx) count[f.k] = (count[f.k] ?? 0) + 1
    }
    won += g.reveal!.success ? 1 : 0
    left += Math.max(0, g.time)
  }
  const avg = (k: string) => `${((count[k] ?? 0) / nights).toFixed(1)} ${k}`
  console.log(`${n} players, ${map}: won ${won}/${nights}, ${(left / nights).toFixed(0)}s left | per night: ${['spotted', 'caught', 'freed', 'wake', 'eaten', 'snap', 'box', 'bell', 'settrap', 'jobdone', 'hole', 'back'].map(avg).join(', ')} | slowest tick ${slowest.toFixed(1)}ms`)
}
