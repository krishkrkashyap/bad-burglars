// Every tunable number in the game. Distances in metres (burglar scale), times in seconds.
export const C = {
  tick: 1 / 20,
  minPlayers: 2,
  maxPlayers: 10,

  nights: 3, // against the computer. In turns everyone is the kid once, or twice with 2 players
  shortNight: 0.7, // nights are this much shorter when there are more than five to play
  momWarning: 30,
  windowOpens: 60, // seconds before Mom, or as soon as the quota is in the sack
  quotaPerPlayer: [80, 130, 180],
  toys: [2, 3, 4], // cat toys, one more for every 4 burglars
  throwRange: 6,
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
  rattleHelps: 1, // each rattling prisoner speeds up everybody's lock by this much
  holdShake: 1.2, // knocking things off a table from the floor
  holdDisarm: 1.5,
  holdLift: 1.5,
  holeCooldown: 0.9,

  // cat: how much the sound fills the cat's meter. kid: how far away the kid hears it.
  noise: {
    run: { cat: 1.6, kid: 5.5 }, // per second
    door: { cat: 2, kid: 10 },
    land: { cat: 2, kid: 8 },
    dropSmall: { cat: 3, kid: 9 },
    dropBig: { cat: 18, kid: 26 },
    shove: { cat: 6, kid: 12 },
    free: { cat: 2, kid: 9 }, // per second
    rattle: { cat: 4, kid: 24 }, // per second
    voice: { cat: 4, kid: 13 }, // per second at full volume
    prank: { cat: 30, kid: 30 },
    snap: { cat: 8, kid: 40 },
    bell: { cat: 6, kid: 99 },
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
    mercy: 4, // seconds he overlooks someone who just got out of the cage
    pause: 6, // proudly admiring a catch
    calm: 9, // after that he does chores away from the cage and notices nobody, so friends get a chance to help
    pausePerExtra: 0.8, // longer for every burglar beyond four
    work: 9,
    mess: 12,
    poke: 1.5,
  },

  trap: {
    // For the smallest house at normal difficulty. Scaled by house size and the host's setting.
    every: [26, 21, 17], // seconds between the computer kid's traps, per night
    playerEvery: 11,
    atStart: [2, 4, 5],
    most: [6, 8, 10],
    level: { few: 0.5, normal: 1, many: 1.8 },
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
    speed: 4.2,
    stroll: 2.4,
    getUp: 1.6,
    hunt: 60, // at most
    giveUp: 30, // without seeing anyone it goes back to sleep
    sight: 12,
    smell: 5, // after a mess it knows where the culprit is for this long
    lose: 4,
    bite: 1.5,
    jump: 2, // anything higher is safe from the cat
    pounce: 1.6, // extra reach onto low things
    eatenFor: 120,
    scratch: 1.5, // each scratching burglar speeds up the way out for everyone inside by this much
    chew: 2.5,
    play: 30, // with a toy, unless somebody more interesting walks by
    headStart: 6, // seconds the thrower can count on, even right next to the cat
    hearsToy: 18,
    distracted: 8, // somebody else this close ends the game
  },

  power: {
    out: 20, // seconds of darkness, unless the kid mends the fuse first
    cool: 70, // before it can be pulled again
    hold: 1.5,
    mend: 2.5,
    eyes: 0.45, // how far the kid still sees. Cats do not mind the dark
  },

  cup: {
    many: 0.7, // paper cups per room
    settle: 0.5, // sit still this long and you are just a cup
    check: 0.5,
    curious: 0.3, // chance that the kid lifts a cup next to a finished chore
    near: 4,
  },

  mission: { reward: [40, 60, 80], cupFor: 5, cupNear: 7 },

  voiceRange: 10,
  rejoinWindow: 60,
  revealLength: 45,
}
