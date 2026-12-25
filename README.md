# Bad Burglars

A first-person party game for 2-10 friends on phones and computers. Rob a giant kid's house before his mom gets home: fill the sack, make a mess to keep him busy, mind his traps and his cat, and quietly keep a bit for yourself.

## Run it

```
npm install
npm start
```

Open the printed address. Phones on the same Wi-Fi can use the `http://192...` address. If they cannot connect, allow Node.js through the Windows firewall on private networks.

## Play over the internet, with microphone

Browsers only allow the microphone on HTTPS pages. A tunnel gives you both:

```
ngrok http 2567
```

Share the `https://...` address, or press "Invite friends" in the lobby. Friends see an ngrok warning page once and tap "Visit Site". It shows them this computer's public IP address.

ngrok's free plan sends 1 GB a month. A full room of 10 uses about 0.14 GB an hour.

## Friends hearing each other

Without setup, the microphone only alerts the kid and the cat. For proximity voice, create a free project at livekit.io, copy `.env.example` to `.env`, fill in the three values and restart.

## Play alone or fill empty seats

Create a room, then add bots with its code:

```
npm run bots -- ABCD 4
```

## For development

| Command | What it does |
|---|---|
| `npm run server` and `npm run client` | Server and client with live reload |
| `npm test` | Rule and room tests |
| `npm run check` | Type check |
| `npx tsx scripts/balance.ts 20` | Plays bot nights and prints how they end. Add `turns` for players as the kid |

Every tunable number is in `shared/constants.ts`. Add `?fps` to the address to see the frame rate. On a computer: WASD, Shift or right mouse button to walk slowly, Space to jump, C to crouch, E or left click to act, 1-3 and the wheel for pockets. Houses are lists of rooms in `shared/house.ts`.
