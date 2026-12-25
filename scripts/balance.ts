// Plays many bot nights as fast as possible and prints how they end. For tuning shared/constants.ts.
import { botInput, newBot } from '../shared/bot.ts'
import { C } from '../shared/constants.ts'
import { addPlayer, createGame, lootInView, startMatch, step, viewFor } from '../shared/sim.ts'

const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
const nights = Number(process.argv[2] ?? 6)
for (const n of [2, 4, 7, 10]) {
  let won = 0, wakes = 0, caught = 0, left = 0
  for (let seed = 1; seed <= nights; seed++) {
    const g = createGame(seeded(seed * 97))
    for (let i = 0; i < n; i++) addPlayer(g, `p${i}`, `P${i}`)
    startMatch(g)
    const minds = g.players.map(newBot)
    while (g.phase === 'night') {
      const loot = lootInView(g)
      g.players.forEach((p, k) => (p.input = botInput(viewFor(g, p), { you: p.id, quota: g.quota, extra: g.doors.extra }, loot, minds[k])))
      g.fx = []
      step(g, C.tick)
      wakes += g.fx.filter((f) => f.k === 'wake').length
      caught += g.fx.filter((f) => f.k === 'caught').length
    }
    won += g.reveal!.success ? 1 : 0
    left += Math.max(0, g.time)
  }
  const avg = (v: number) => (v / nights).toFixed(1)
  console.log(`${n} players: won ${won}/${nights}, per night: ${avg(wakes)} wake-ups, ${avg(caught)} caught, ${avg(left)}s left`)
}
