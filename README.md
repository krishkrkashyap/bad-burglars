<div align="center">

# Bad Burglars

**Rob a giant kid's house before his mom gets home. Then rob your friends.**

A first-person party game for 2-10 players that runs in the browser, on phones and computers.<br>
No install, no accounts. Share a link and play.

[![Tests](https://github.com/krishkrkashyap/bad-burglars/actions/workflows/test.yml/badge.svg)](https://github.com/krishkrkashyap/bad-burglars/actions/workflows/test.yml)

<img src="docs/media/gameplay.gif" width="760" alt="The kid chasing a burglar down the hall, plates being smashed, the cat being distracted with a toy, hiding under a paper cup, a power cut and the morning reveal">

</div>

## The idea

You are tiny. The house is huge. A giant kid is doing the chores his mom left him, and she is back in five minutes.

Your crew has to fill the sack by the window or **nobody** gets paid. But only the **richest** burglar wins, and anything in your pockets is yours alone. So how much do you keep?

At the end of each night, everyone sees exactly what everyone else was hiding.

## What can go wrong

- **The kid** hears you running, chases you, and puts you in a cage. Smash plates or spill milk tea to give him more chores. If he runs out of work, he hunts.
- **The cat** wakes up when something breaks and goes after whoever did it. If it eats you, scratch its belly from the inside to get out sooner.
- **Traps:** mousetraps, honey, boxes on sticks, bells. Jump over them, or shove a friend in.
- **Your friends** have secret missions. "Shove Mia twice." "Put nothing in the sack." "Be the last one out." You find out in the morning.

And what can go right: crawl through mouse holes, climb toy blocks onto the tables, cut the power, or sit very still under a paper cup.

| | |
|---|---|
| ![Playing as the giant kid, with burglars and a cat below](docs/media/play-as-the-kid.webp) | ![Looking out of a mouse hole into the kitchen](docs/media/mouse-hole.webp) |
| **One of you can be the kid.** Do your chores, set traps, catch your friends. | **Mouse holes** hide you and lead to other rooms. |
| ![Burglars in the study](docs/media/study.webp) | ![The lobby with room code and host options](docs/media/lobby.webp) |
| **Three houses**, from a cottage to a mansion with eight rooms. | **Join with a 4-letter code** or a link. The host picks the house and traps. |

**Proximity voice chat:** friends hear you only when they are close. So does the kid.

## Play it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/krishkrkashyap/bad-burglars.git
cd bad-burglars
npm install
npm start
```

Open the address it prints. Phones on the same Wi-Fi can join with the `http://192...` address.

**Alone?** Create a room and fill it with bots: `npm run bots -- ABCD 4`, with your room code.

**Friends elsewhere?** Run `ngrok http 2567` and share the `https://` link. The microphone needs HTTPS, so voice only works this way or on a real host. A full room of 10 uses about 0.14 GB an hour. Visitors see an ngrok page once, which shows your public IP address.

**Hear each other?** Create a free project at [livekit.io](https://livekit.io), copy `.env.example` to `.env`, fill in the three values and restart. Without it, the microphone only gets you into trouble with the kid and the cat.

### Controls

| | Computer | Phone |
|---|---|---|
| Move | WASD | Left thumb |
| Walk slowly, silently | Shift or right mouse button | Push the stick halfway |
| Look | Mouse | Right thumb |
| Do things | E or left click | Yellow button |
| Jump | Space | Blue button |
| Crouch | C | Arrow button |
| Pockets | 1 2 3 and wheel | Tap a pocket |

## How it is built

TypeScript everywhere. [Three.js](https://threejs.org) draws, [Colyseus](https://colyseus.io) runs the rooms, [LiveKit](https://livekit.io) carries the voices.

```
shared/   the rules, as plain functions with no network or graphics
server/   rooms, input checks, and what each player is allowed to know
client/   rendering, prediction, sound, controls, screens
test/     rules, rooms, and whole nights played by bots
```

Some parts you might enjoy reading:

- **No asset files.** Every model is built and every sound is synthesised in code. The first load is under 300 kB compressed, plus the voice library if you use it.
- **Secrets stay on the server.** Each player gets their own snapshot. Pockets, missions and the true sack total never reach anyone else, and a player who is the kid cannot tell which paper cups are hollow.
- **The phone predicts, the server decides.** Both run the same movement function from `shared/`, so jumping and climbing feel instant and still cannot be cheated.
- **No physics engine.** The house is a floor plan of boxes with heights, which is enough for jumping, climbing and crawling.
- **A test hunts for camping spots.** It checks thousands of places a burglar can stand, in every house, and fails if the kid or the cat cannot reach one.
- **A new house is a list of rooms.** Rooms are drawn once as plans in [`shared/house.ts`](shared/house.ts), and collision, path finding and the 3D model all come from the same data.

The full rules and design are in [docs/DESIGN.md](docs/DESIGN.md).

## Change it

```bash
npm run server     # game server with reload
npm run client     # client with live reload, in a second terminal
npm test           # rules, rooms and bot matches
npm run check      # types
npx tsx scripts/balance.ts 20   # play 20 bot nights and see who wins
```

Every tunable number is in [`shared/constants.ts`](shared/constants.ts). Make the cat faster. Make the kid blind. Tell us what happened.

Ideas for new rooms, traps and secret missions are very welcome as issues or pull requests.

## License

[MIT](LICENSE). Use it, change it, share it.

---

<div align="center">

**If a friend shoved you into a mousetrap, give the game a ⭐**

</div>
