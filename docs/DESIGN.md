# Bad Burglars: Design Spec

Date: 2026-12-25
Status: built, awaiting playtest on real phones

## 1. Summary

Bad Burglars is a first-person 3D party game for 2-10 friends, played in the phone browser on Android and iOS, and on a computer. Tiny burglars rob a house while a giant kid does the chores his mom left him. Mom's return is the deadline for both sides. The burglars must hit a shared quota, but only the richest player wins, so everyone is tempted to cheat.

**Success criteria**

- A friend goes from tapping a link to standing in the lobby without installing anything or making an account.
- The same rules work with 2 players and with 10.
- At least 30 fps on the group's own phones.
- After a playtest, people argue about who pocketed what and want another match.

**Not in version 1:** accounts, shop, upgrades, more houses, matchmaking with strangers, app store release.

## 2. Game rules

All numbers live in `shared/constants.ts` and are tuned from playtests.

### 2.1 Match

- 3 nights of 5 to 6 minutes depending on the house, ending when Mom comes home. A warning sounds 30 seconds before.
- Quota per burglar: 80, 130, then 180.
- A night succeeds if the sack holds the quota and at least one burglar escaped.
- The host picks who plays the kid: the computer, or the players in turn. Against the computer a failed night ends the match. In turns every night is played, and there are as many nights as players (4 with 2 players), so everyone is the kid equally often. With more than 5 nights each is 30% shorter.
- The player with the most money after the last night wins.
- A night also ends when every burglar has escaped or is caged. Someone inside the cat keeps it going.

### 2.2 Loot, sack and pockets

- Small loot (20-60) goes in the hands, then in one of 3 private pockets or the sack. Some of it lies on table tops.
- Number keys or a tap store the held item in a pocket, or swap it with what is there. The mouse wheel steps through what is already pocketed.
- Big loot (150-300) needs two burglars, fits only in the sack, and cannot be carried while jumping.
- The sack is split evenly among escaped burglars. Pockets are theirs alone and do not count for the quota.
- The window opens once the quota is in the sack, or for the last 60 seconds. Leaving early with a full share is not possible.
- Small items can be taken back out of the sack with a 2 second hold.
- The screen shows the sack total each player last saw, not the true one.
- Shoving makes someone drop what they hold and one pocket item.

### 2.3 The kid

- Does more chores in a bigger house and on later nights, see 2.11. Each takes 9 seconds of work.
- Steered by the computer he does messes first, goes to look at sounds he hears, chases burglars he sees, and runs out of breath after 5.5 seconds. Someone he failed to catch he ignores for a while. With no chores left he roams the house hunting.
- He sees worse while working, and on the earlier nights. Crouching makes burglars harder to see.
- Caught burglars drop everything and go into the cage. A friend can free them in 5 noisy seconds. After 60 seconds the lock gives way by itself, sooner when prisoners rattle it. Each one rattling adds to the speed.
- After a catch he rests, then does chores away from the cage and notices nobody for 9 seconds, so friends get a chance to help.
- A player as the kid does chores, mends the fuse, checks paper cups, sets traps, catches burglars and pokes them out of mouse holes. Mom pays an allowance for chores done, burglars still inside at the end, and a failed robbery. If that player drops out, the computer takes over.

### 2.4 Mischief

- Plates, bowls, milk tea, vases, flour, plants, toys, laundry, books, ink, paint, shampoo, toilet paper and bleach can be broken or spilled with one press. Things on tables can also be shaken down from the floor by holding the button.
- Each mess is one more chore of 12 seconds. Every mess Mom finds pays each escaped burglar 10 more.
- Plates, bowls, tea, vases, ink, paint and bleach wake the cat at once.

### 2.5 The cat

- Sleeps until noise fills its meter or something loud breaks, then hunts, starting with the culprit. It gives up after 30 seconds without seeing anyone, or after 60 seconds in all.
- It cannot open doors. If a closed door is between it and its basket, it sleeps where it is.
- Cat toys lie around the house. A thrown toy makes the cat forget who it was after and play for up to 30 seconds, until another burglar comes within 8 metres or someone takes the toy.
- A swallowed burglar drops everything, is out for 120 seconds, and is then coughed up in the exit room. Scratching its belly from inside makes that 48 seconds, and 30 seconds when two scratch together. The cat goes back to sleep after a meal.
- It cannot reach mouse holes, anything higher than 2 metres, the inside of a box trap, or far under furniture. The kid can reach everything except mouse holes and the space under furniture. A test scans the whole house for spots that break this. At the edge of furniture its paw still gets you.

### 2.6 Traps

| Trap | Effect |
|---|---|
| Mousetrap | Stuck for 4 seconds, drops the held item |
| Honey | Slow while in it |
| Box | Stuck for 12 seconds unless a friend lifts it |
| Bell | Tells the kid exactly where you are |

Traps can be jumped over or disarmed. Honey cannot be disarmed.

### 2.7 Moving and hiding

- Walking is silent, running is not. Jumping reaches 1.3 metres, and toy blocks lead up to tables, the counter and the bed.
- Crouching fits under low furniture. Connected mouse holes hide a burglar completely and lead to other rooms.

### 2.8 Secret missions

- Each burglar gets one private goal per night, such as shoving a certain friend twice, putting nothing in the sack, or being the last one out. Missions differ within a crew.
- Done and escaped pays 40, 60 or 80, depending on the night, if the night succeeds.
- Nobody else is told until the morning reveal, which shows every mission and whether it was done.

### 2.9 Power cut

- One fuse box hangs in the hall. Pulling the fuse takes 1.5 seconds and darkens the house for up to 20 seconds. It can be pulled again after 70 seconds.
- In the dark the kid sees less than half as far and stops his chores to mend the fuse. The cat sees as well as ever.

### 2.10 Paper cups

- A few cups stand around the house. A burglar under one who sits still for half a second is ignored by the kid and the cat.
- Moving in the kid's sight, or getting in while he looks, gives it away. He also lifts a cup where he heard a noise, and sometimes one next to a finished chore.
- A player who is the kid sees all cups alike and has to check them. An empty cup that was checked is gone.
- Under a cup a burglar crawls and can do nothing else. A shove knocks it off.

### 2.11 Houses and host options

| House | Rooms besides the hall | Chores per night | Minutes | Auto picks it for |
|---|---|---|---|---|
| Cottage | 4 | 6, 7, 8 | 5 | 2-4 players |
| House | 6 | 8, 10, 12 | 5.5 | 5-7 |
| Mansion | 8 | 11, 13, 15 | 6 | 8-10 |

- The host picks the house, few, normal or many traps, and who plays the kid.
- Rooms are 22 by 16 metres. Each is drawn once as a plan and placed on a grid, so a new house is a list of rooms.
- Trap numbers grow with the house. Quota, loot and noise depend on the number of burglars.

## 3. Controls and screen

| Phone | Computer | Action |
|---|---|---|
| Left thumb | WASD, Shift or right mouse button to walk slowly | Move |
| Right thumb | Mouse | Look |
| Yellow button | E or left mouse button | Whatever its label says |
| Blue arrow up | Space | Jump, or next mouse hole |
| Arrow down | C | Crouch |
| Slots | 1-3, wheel | Pockets. Traps for the kid on 1-4 |

- The screen shows the cat's meter, what the kid is doing, the last seen sack total or the chores left, and the time until Mom is home.
- iPhone browsers do not let a page lock orientation, so portrait shows a prompt to turn the phone.

## 4. Look and sound

- Chunky low-poly, lit rooms, giant furniture, burglars with striped shirts and masks.
- Sound tells where danger is: the kid hums while he works, the cat purrs while it sleeps.
- Models and sounds are generated in code, so there are no asset files or licences.

## 5. Architecture

TypeScript throughout, in three parts:

| Part | Purpose | Depends on |
|---|---|---|
| `shared` | Game rules as pure functions, constants, house floor plan, message types | nothing |
| `server` | Rooms, connections, running the rules, sending each player a filtered snapshot | `shared`, Colyseus |
| `client` | Rendering, input, sound, screens | `shared`, Three.js, Vite, Colyseus client, LiveKit client |

- **The rules are a floor plan with heights.** Collision is circles against boxes that have a bottom and a top, which gives jumping, climbing and crawling without a physics engine. Sight lines and path finding stay flat.
- `shared` takes a state, the inputs and a time step, and returns the next state. It knows nothing about networking or rendering, so tests and bots can run it directly.
- The floor plan is data. Client geometry and server collision are both built from it, so they cannot disagree.

### 5.1 Data flow

1. The client sends inputs (move direction, look angle, crouch, button) to the server, up to 20 times a second.
2. The server validates them, steps the rules at 20 ticks a second and sends each player a snapshot of what they may know.
3. The client predicts its own movement using the same `shared` movement function and corrects itself when the server disagrees. Other players, the kid and the cat are drawn slightly in the past and interpolated.

### 5.2 What is secret

- Pocket contents and the true sack total are sent only to players allowed to see them (2.3) until the morning reveal.
- Player positions are sent to everyone, and voice distance is applied on the listener's phone. A modified client could abuse both. That is accepted for a game among friends.

### 5.3 Rooms

- Creating a room gives a 4-letter code, without easily confused letters, and a share link containing it.
- Players enter a name of 1-12 characters. Names are always displayed as plain text.
- The first player is host and starts the match. If the host leaves, the longest-present player becomes host.
- Someone joining mid-match spectates until the next night and starts with no money.
- Room creation and join attempts are rate limited per address.

### 5.4 Voice (milestone 4)

- Voice runs through a LiveKit relay. The game server issues access tokens only to players in the room.
- During a night, volume falls to silence at 10 metres. In the lobby and the reveal everyone hears everyone. Escaped players hear free burglars but are not heard by them.
- Without LiveKit keys the game runs normally: the kid and the cat still hear the mic, but friends do not.
- Volume is applied through Web Audio gain, because iOS ignores volume set directly on media elements.
- Each phone measures its own mic level and sends a loudness number from 0 to 1, clamped by the server, for the wake meter.
- Nothing is recorded. A player who refuses the mic can still play, silently.

## 6. When things go wrong

| Situation | Behaviour |
|---|---|
| Phone locks or signal drops | Burglar freezes in place and can still be shoved or caught. The player has 60 seconds to return to the same spot. |
| Gone longer than 60 seconds | Burglar is removed and their loot falls. They keep earned money and can rejoin next night. If they had already escaped, they are still paid. |
| Fewer than 2 players connected for 60 seconds | Match ends and remaining players return to the lobby. |
| Everyone gone for 60 seconds | Room is closed. |
| Wrong or expired code | Clear message, with an option to create a room. |
| Room full | Clear message. |
| Invalid input message | Ignored. Repeated abuse disconnects the sender. |
| Voice relay down | Game continues without voice and shows a small notice. |
| Server restart | Live matches are lost. Accepted for version 1. |

## 7. Performance targets

- 30 fps or better on the group's phones.
- First load under 10 MB.
- Under 100 draw calls and 100,000 triangles in view. No real-time shadows beyond simple blobs under characters.

## 8. Testing

- Automated tests on `shared`: quota success and failure, sack split, pocket payout, shove drops, noise, chores, the kid, the cat, traps, mouse holes, jumping, cage and rescue, taking turns, night end conditions.
- Bots that connect as real clients and fill a 10-player room, used for load checks and solo development.
- A two-client test for join by code, reconnect within 60 seconds, and host handover.
- Every milestone ends with a check on real Android and iOS phones.

## 9. Status

All of the above is built. Still open: a playtest on real phones, tuning from it, a LiveKit project for proximity voice, and permanent hosting.
