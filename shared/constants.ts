// Every tunable number in the game. Distances in metres (burglar scale), times in seconds.
export const C = {
  tick: 1 / 20,
  minPlayers: 2,
  maxPlayers: 10,
  extraRoomsAt: 5,

  nights: 3, // against the computer. In turns everyone is the kid once, or twice with 2 players
  nightLength: 300, // until Mom is home
  shortNight: 210, // with many turns to play
  momWarning: 30,
  windowOpens: 60, // seconds before Mom, or as soon as the quota is in the sack
  quotaPerPlayer: [80, 130, 180],
  smallLootOfQuota: 1.5,
  totalLootOfQuota: 2.5,
  highLoot: 0.25, // share of small loot that lies on table tops
  smallValue: [20, 60],
  bigValue: [150, 300],
  messBonus: 10, // for every escaped burglar, per mess Mom finds

  run: 4,
  walk: 2.2,
  crouch: 1.3,
  carryBig: 1.8,
  runStick: 0.85,
  bodyRadius: 0.35,
  standing: 1.2,
  ducked: 0.65,
  jump: 5.7,
  gravity: 12,
  stepUp: 0.3,

  pockets: 3,
  reach: 1.7,
  reachUp: 1.3,
  carryBreak: 4,
  sackReach: 2.6,
  sackSight: 14,

  shoveCooldown: 3,
  shovePush: 7,

  holdTake: 2,
  holdEscape: 2,
  holdFree: 5,
  cageTime: 60, // then the lock gives way by itself
  holdPrank: 1,
  holdDisarm: 1.5,
  holdLift: 1.5,
  holeCooldown: 0.9,

  // cat: how much the sound fills the cat's meter. kid: how far away the kid hears it.
  noise: {
    run: { cat: 3, kid: 5.5 }, // per second
    door: { cat: 4, kid: 10 },
    land: { cat: 4, kid: 8 },
    dropSmall: { cat: 5, kid: 9 },
    dropBig: { cat: 25, kid: 26 },
    shove: { cat: 10, kid: 12 },
    free: { cat: 4, kid: 9 }, // per second
    rattle: { cat: 10, kid: 24 }, // per second
    voice: { cat: 6, kid: 13 }, // per second at full volume
    prank: { cat: 40, kid: 30 },
    snap: { cat: 12, kid: 40 },
    bell: { cat: 10, kid: 99 },
  },
  voiceFloor: 0.15,
  noiseFactorAt10: 0.4,
  quietBeforeDrain: 1,
  drain: 2,
  stirAt: 70,

  kid: {
    radius: 0.9,
    walk: 3,
    run: 4.25,
    wind: 5.5, // seconds of running before he is out of breath
    rest: 5,
    sight: 11,
    workSight: 6,
    crouchSight: 0.6,
    eyes: [0.75, 0.9, 1], // how sharp his eyes are, per night
    feel: 3,
    reach: 2.6,
    reachHigh: 5, // up on furniture
    reachUnder: 4.3, // under a table
    bored: 12, // ignores someone he could not get, unless they come close
    grab: 0.35,
    search: 3,
    pause: 6, // proudly admiring a catch
    pausePerExtra: 0.8, // longer for every burglar beyond four
    chores: [5, 6, 7],
    extraChores: 2,
    work: 9,
    mess: 12,
    poke: 1.5,
  },

  trap: {
    every: [24, 19, 15], // seconds between the computer kid's traps, per night
    playerEvery: 11,
    atStart: [3, 5, 7],
    most: [7, 10, 13],
    snapReach: 0.55,
    snapHold: 4,
    honeyReach: 1.35,
    honeySlow: 0.35,
    boxReach: 0.85,
    boxHold: 12,
    bellReach: 0.8,
    clear: 0.25, // jump higher than this and floor traps miss you
    grace: 2,
  },

  cat: {
    radius: 0.7,
    speed: 4.6,
    stroll: 2.6,
    getUp: 1.2,
    hunt: 45,
    sight: 14,
    smell: 7, // after a mess it knows where the culprit is for this long
    lose: 5,
    bite: 1.5,
    jump: 2, // anything higher is safe from the cat
    pounce: 1.6, // extra reach onto low things
    eatenFor: 120,
    chew: 2.5,
  },

  voiceRange: 10,
  rejoinWindow: 60,
  revealLength: 45,
}
