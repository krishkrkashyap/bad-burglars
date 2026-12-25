import { networkInterfaces } from 'node:os'
import { server } from './app.ts'
import { voiceReady } from './voice.ts'

const port = Number(process.env.PORT) || 2567
await server.listen(port)

const lan = Object.values(networkInterfaces()).flat().filter((a) => a?.family === 'IPv4' && !a.internal).map((a) => `http://${a!.address}:${port}`)
console.log(`Bad Burglars is running on http://localhost:${port}`)
console.log(`Phones on the same Wi-Fi: ${lan.join('  or  ')}`)
console.log(voiceReady ? 'Voice relay: on' : 'Voice relay: off (no LiveKit keys in .env)')
