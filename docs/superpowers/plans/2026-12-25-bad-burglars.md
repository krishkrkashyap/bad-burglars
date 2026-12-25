# Bad Burglars Implementation Plan

**Goal:** Playable Bad Burglars (spec milestones 1-3, plus voice and procedural art and sound) by 19:00 on 2026-12-25.

**Architecture:** One npm package. `shared/` holds the rules as plain TypeScript with no I/O. `server/` is a Colyseus room that steps the rules at 20 Hz and sends each player a filtered snapshot. `client/` is Three.js with a DOM overlay, and predicts its own movement with the shared movement function.

**Stack:** TypeScript, Vite, Three.js, Colyseus 0.18, LiveKit, Vitest.

## Decisions made while planning

- **Snapshots, not Colyseus schema.** What a player may see differs per player (pockets, sack total), so the server builds one plain snapshot per player. Colyseus still provides rooms and transport.
- **Rejoin by private player key.** The browser keeps a random key. Joining again with the same key within 60 seconds reclaims the burglar. One path covers signal loss, a locked phone and a page reload.
- **Procedural models and sounds** replace CC0 packs, so there is nothing to download or credit.
- **Voice relay is optional at runtime.** Without LiveKit keys the mic still wakes the giant and the game shows a notice.

## Contract

| File | Exports |
|---|---|
| `shared/constants.ts` | `C`, every tunable number |
| `shared/house.ts` | `HOUSE` floor plan, `moveBody`, `lineOfSight`, `underCover`, `findPath` |
| `shared/sim.ts` | `createGame`, `addPlayer`, `dropPlayer`, `removePlayer`, `startNight`, `step`, `viewFor`, types `Game`, `Input`, `Snap` |
| `shared/bot.ts` | `botInput(snap, room, loot, memory)` returning an `Input` |
| `server/room.ts` | `HeistRoom`: codes, join and rejoin, host, input validation, tick loop |
| `server/index.ts` | HTTP server, static client, rate limit, voice tokens |
| `client/*` | `net`, `input`, `world`, `actors`, `sound`, `voice`, `ui`, `main` |

## Tasks

- [x] 1. Rules: constants, house, sim, bot. Check: `test/sim.test.ts` covers every rule listed in spec section 8, and bots finish a night with 2 and 10 players.
- [x] 2. Server: room, codes, rejoin, limits. Check: `test/room.test.ts` covers join by code, rejoin, host handover, room full, bad input, hidden pockets.
- [x] 3. Client: controls, world, actors, screens, sound. Check: typecheck, build, and a two-browser run with screenshots.
- [x] 4. Voice: mic loudness, LiveKit proximity audio. Check: loudness raises the meter in a browser with a fake mic.
- [x] 5. Load check with 10 bots, code review, README with run and phone instructions.
- [ ] 6. On real phones, by the user: controls feel good, 30 fps or better.
