# Bad Burglars: Design Spec

Date: 2026-12-25
Status: built, awaiting playtest on real phones

## 1. Summary

Bad Burglars is a first-person 3D party game for 2-10 friends, played in the phone browser on Android and iOS. Tiny burglars rob a sleeping giant's house. The crew must hit a shared quota or everyone loses, but only the richest burglar wins, so everyone is tempted to cheat.

**Success criteria**

- A friend goes from tapping a link to standing in the lobby without installing anything or making an account.
- The same rules work with 2 players and with 10.
- At least 30 fps on the group's own phones.
- After a playtest, people argue about who pocketed what and want another match.

**Not in version 1:** accounts, shop, upgrades, more houses, matchmaking with strangers, app store release, desktop-specific controls (keyboard and mouse exist only as a development aid).

## 2. Game rules

All numbers are starting values. They live in one constants file and are tuned from playtests.

### 2.1 Match

- A match is 3 nights. Each night lasts up to 6 minutes, ending at sunrise.
- Night quota per player at night start: 100, then 150, then 200.
- A night **succeeds** if the sack holds at least the quota and at least one burglar escaped. Otherwise it **fails**.
- A failed night ends the match. The giant wins and no burglar does.
- After three successful nights the burglar with the most money wins. Ties share the win.
- A night ends when no free burglar is left inside (everyone has escaped or is caged), or at sunrise.

### 2.2 Loot

| Type | Carry | Can go in | Value |
|---|---|---|---|
| Small (ring, coin, spoon) | One burglar, in hands | Pocket or sack | 20-60 |
| Big (painting, golden harp) | Two burglars, slow | Sack only | 150-300 |

- Total loot spawned each night is about 2.5 times the quota. Small loot alone is worth at least 1.2 times the quota, so a night stays winnable when nobody is free to help carry.
- A grabbed small item is held in the hands, where others can see it. Tapping an empty pocket slot hides it. Tapping a full slot with empty hands takes it back out.
- One burglar can grab a big item but cannot move it until a second one grabs it. If either lets go, it falls and makes noise. Loot never breaks.

### 2.3 Sack and pockets

- **Sack:** sits beside the exit window. Counts toward the quota. On a successful night its value is split evenly among the burglars who escaped, rounded down.
- **Pockets:** 3 slots per burglar. Contents are private and do not count toward the quota. On a successful night an escaped burglar keeps their full pocket value.
- On a failed night nobody is paid.
- An empty-handed burglar can hold the button at the sack for 2 seconds to take out the most recently added small item. Big items cannot be taken out.
- The sack total is **not** broadcast. The screen shows the quota and the last sack total that player saw, refreshed only while the sack is in their sight. This is what makes stealing from the sack possible to get away with.

### 2.4 Shove

- Makes the target drop what they are holding plus one random pocket item, and pushes them back a short distance.
- Makes noise. 3-second cooldown.

### 2.5 Noise and the giant

The wake meter runs from 0 to 100 and is visible to everyone.

| Source | Meter added |
|---|---|
| Walking or crouching | 0 |
| Running | 3 per second |
| Opening or closing a door while standing | 4 |
| Dropping a small item | 5 |
| Shove | 10 |
| Dropping a big item | 25 |
| Freeing a caged burglar | 4 per second |
| Rattling the cage | 10 per second |
| Voice (milestone 4) | 0-6 per second, by loudness |

- Every addition is multiplied by a player-count factor: 1.0 at 2 players, falling linearly to 0.4 at 10.
- After 1 second without noise the meter drains by 2 per second.
- **Asleep** (below 70): snoring.
- **Stirring** (70 and above): snoring stops. This is the warning.
- **Awake** (100): the giant walks to the most recent noise and hunts for 45 seconds. New noises redirect him. The meter is frozen while he is awake.
- He chases any burglar he can see within 12 metres. He is slightly faster than a running burglar, so escaping means breaking line of sight.
- Crouching under furniture hides a burglar: the giant cannot see or grab them there. If he was already chasing, he searches the last place he saw them for 3 seconds and then moves on.
- After the hunt he goes back to bed and the meter resets to 30.

### 2.6 Cage

- A caught burglar drops everything, pockets included, where they were caught, and is moved to the cage in the kitchen. The giant pauses for 2 seconds.
- There is one shared cage. A free burglar holds the button for 5 seconds to release whoever has been caged longest.
- Caged burglars can talk and can rattle the bars.
- Anyone caged when the night ends gets no share.

### 2.7 Escape and morning

- Holding the button at the window for 2 seconds escapes. A held item is dropped first. There is no re-entry that night.
- Escaped burglars spectate a free burglar until the night ends.
- Burglars still inside at sunrise count as caught and get no share.
- The **morning reveal** shows the sack total against the quota, then each burglar's pockets one at a time, then the standings.

### 2.8 Player count

- Minimum 2 to start, maximum 10.
- Quota, loot and the noise factor are fixed from the player count at the start of each night.
- Extra rooms open at 5 or more players.

## 3. Controls and screen

- Left thumb: floating joystick. Pushing it fully runs, partly walks. Walking makes no noise but is slower than running; crouching is slower still and is needed for hiding and for quiet doors.
- Right thumb: drag to look.
- One context button acts on the nearest target in front of the player, and its label says what it will do: Free, Grab, Put in sack, Take, Open, Close, Escape, Shove. With a held item and no target it says Drop.
- Crouch toggle. Three pocket slots.
- Display: wake meter, quota and last seen sack total, time to sunrise.
- Landscape. In portrait the game shows a "rotate your phone" prompt, because iPhone browsers do not let a page lock orientation.
- The page requests a screen wake lock during a match where the browser supports it.

## 4. Look and sound

- Burglars are tiny and the house is giant-sized. Table legs are like tree trunks.
- Chunky low-poly, moonlit blue rooms, a warm glow on loot. Burglars are round blobs with striped shirts and masks, each in its own colour, with names shown at close range.
- One single-storey house: exit room, hall, living room, kitchen with the cage, bedroom, plus two extra rooms for 5 or more players.
- Sound carries the giant's state: snoring, silence, then footsteps that grow louder and shake the camera.
- Models and sounds are generated in code, so there are no asset files or licences.

## 5. Architecture

TypeScript throughout, in three parts:

| Part | Purpose | Depends on |
|---|---|---|
| `shared` | Game rules as pure functions, constants, house floor plan, message types | nothing |
| `server` | Rooms, connections, running the rules, sending each player a filtered snapshot | `shared`, Colyseus |
| `client` | Rendering, input, sound, screens | `shared`, Three.js, Vite, Colyseus client, LiveKit client |

- **The rules are 2D.** The world is drawn in 3D, but positions, walls, sight lines and the giant's pathfinding use a flat floor plan. There is no physics engine. Collision is circles against wall segments and boxes.
- `shared` takes a state, the inputs and a time step, and returns the next state. It knows nothing about networking or rendering, so tests and bots can run it directly.
- The floor plan is data. Client geometry and server collision are both built from it, so they cannot disagree.

### 5.1 Data flow

1. The client sends inputs (move direction, look angle, crouch, button) to the server, up to 20 times a second.
2. The server validates them, steps the rules at 20 ticks a second and sends each player a snapshot of what they may know.
3. The client predicts its own movement using the same `shared` movement function and corrects itself when the server disagrees. Other players and the giant are drawn slightly in the past and interpolated.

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
- Without LiveKit keys the game runs normally: the mic still wakes the giant, but friends are not heard.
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

- Automated tests on `shared`: quota success and failure, sack split, pocket payout, shove drops, wake meter and giant states, cage and rescue, night end conditions.
- Bots that connect as real clients and fill a 10-player room, used for load checks and solo development.
- A two-client test for join by code, reconnect within 60 seconds, and host handover.
- Every milestone ends with a check on real Android and iOS phones.

## 9. Milestones

Each is playable and gets its own implementation plan.

1. **Gray box:** create and join by code, walk and look around plain rooms with others. Gate: controls feel good and the frame rate target is met on real phones. If not, fix that before continuing.
2. **Heist:** loot, sack, pockets, two-person carry, shove, quota, three nights, morning reveal.
3. **Giant:** wake meter, hunt, hiding, cage, rescue. Put online over HTTPS and playtest with friends. Gate: it is fun with placeholder art.
4. **Voice:** proximity chat and mic noise.
5. **Polish:** final models, sound, number tuning.

Hosting provider and region are chosen in milestone 3, based on where the players live. Library versions are checked against current documentation when each plan is written.
