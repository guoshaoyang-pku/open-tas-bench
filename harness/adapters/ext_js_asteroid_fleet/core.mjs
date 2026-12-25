// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/types.ts
var SHIP_CLASSES = [
  "drone",
  "barge",
  "hauler",
  "fighter",
  "scout",
  "repair",
  "harvester"
];
var ROUTE_RESOURCES = ["ore", "h2", "energy"];

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/config.ts
var TICK_HZ = 10;
var DT = 1 / TICK_HZ;
var COVER_BACKOFF = 30;
var SHIP_STATS = {
  drone: {
    name: "Mining drone",
    short: "Drone",
    role: "Mines ore, small load",
    slots: 1,
    cost: 40,
    hull: 20,
    speed: 11,
    cargo: 10,
    damage: 0,
    range: 0,
    sensor: 0,
    evasion: 0,
    color: "#56b4e9"
  },
  barge: {
    name: "Mining barge",
    short: "Barge",
    role: "Mobile depot, compresses ore",
    slots: 4,
    cost: 600,
    hull: 220,
    speed: 3.2,
    cargo: 400,
    damage: 0,
    range: 0,
    sensor: 0,
    evasion: 0,
    color: "#e69f00"
  },
  hauler: {
    name: "Hauler",
    short: "Hauler",
    role: "Shuttles barge to carrier",
    slots: 2,
    cost: 280,
    hull: 90,
    speed: 6.5,
    cargo: 180,
    damage: 0,
    range: 0,
    sensor: 0,
    evasion: 0,
    color: "#f0e442"
  },
  fighter: {
    name: "Fighter",
    short: "Fighter",
    role: "Escort and intercept",
    slots: 2,
    cost: 240,
    hull: 60,
    speed: 16,
    cargo: 0,
    damage: 9,
    range: 9,
    sensor: 55,
    evasion: 0.35,
    color: "#d55e00"
  },
  scout: {
    name: "Scout",
    short: "Scout",
    role: "Finds rich veins, early warning",
    slots: 1,
    cost: 200,
    hull: 25,
    speed: 18,
    cargo: 0,
    damage: 0,
    range: 0,
    sensor: 80,
    evasion: 0.2,
    color: "#cc79a7"
  },
  repair: {
    name: "Repair drone",
    short: "Repair",
    role: "Heals barges and fighters",
    slots: 1,
    cost: 320,
    hull: 35,
    speed: 12,
    cargo: 0,
    damage: 0,
    range: 6,
    sensor: 60,
    evasion: 0,
    color: "#2fd6a0"
  },
  harvester: {
    name: "Gas harvester",
    short: "Harvester",
    role: "Skims H2 for fusion",
    slots: 3,
    cost: 800,
    hull: 120,
    speed: 4.5,
    cargo: 60,
    damage: 0,
    range: 0,
    sensor: 0,
    evasion: 0,
    color: "#b8a6ff"
  }
};
var MINING_RATE = 2.4;
var DOCK_RADIUS = 4;
var CARRIER_SENSOR = 45;
var CARRIER_TURN_RATE = 0.9;
var COVER_RADIUS = 28;
var HANGAR_TYPES = {
  launch: {
    name: "Launch bay",
    blurb: "Fast launch",
    launchInterval: 0.35,
    repairRate: 0.04,
    storage: 0,
    tier: 1
  },
  drydock: {
    name: "Dry dock",
    blurb: "Fast repairs",
    launchInterval: 1.2,
    repairRate: 0.2,
    storage: 0,
    tier: 2
  },
  cargo: {
    name: "Cargo bay",
    blurb: "+1500 carrier ore storage",
    launchInterval: 1,
    repairRate: 0.04,
    storage: 1500,
    tier: 1
  },
  fabricator: {
    name: "Fabrication bay",
    blurb: "Reserve rebuilds 40 % faster",
    launchInterval: 0.8,
    repairRate: 0.08,
    storage: 0,
    tier: 3,
    rebuildMult: 0.6
  }
};
function tierHint(tier) {
  return tier >= 3 ? "Warp to a Deep space system (Star map / Carrier tab)" : "Warp to a Frontier system (Star map / Carrier tab)";
}
function hangarLocked(type, furthestTier) {
  const t = HANGAR_TYPES[type].tier;
  if (furthestTier >= t) return null;
  return `${HANGAR_TYPES[type].name}s: ${tierHint(t)}`;
}
var BASE_STORAGE = 2e3;
var SOFT_HANGAR_SLOTS = 12;
var SOFT_HANGARS = 5;
var HANGAR_SLOT_COST = (slots) => {
  const base = 120 * Math.pow(1.45, slots - 6);
  const over = Math.max(0, slots - SOFT_HANGAR_SLOTS);
  return Math.round(base * Math.pow(1.5, over));
};
var NEW_HANGAR_COST = (count) => {
  const base = 1500 * Math.pow(3, count - 2);
  const over = Math.max(0, count - SOFT_HANGARS);
  return Math.round(base * Math.pow(2, over));
};
var CARRIER_COST = (owned) => 2e4 * 6 ** (owned - 1);
var DEFAULT_STANCE = {
  engagement: "defensive",
  underFire: "retreatHull",
  retreatAt: 0.3,
  mining: "safe"
};
var CARD_SLOTS = 12;
var MAX_CONDITIONS = 3;
var frac = (min, max, def) => ({
  min,
  max,
  step: 0.05,
  pct: true,
  def
});
var kms = (min, max, step, def) => ({
  min,
  max,
  step,
  pct: false,
  def
});
var CONDITION_DEFS = {
  cargoAbove: { value: frac(0.05, 1, 0.8), ship: true },
  hullBelow: { value: frac(0.05, 0.95, 0.3), ship: true },
  // 0 means anywhere in the system. Without a unit it measures from the carrier.
  pirateWithin: { value: kms(0, 100, 2, 28), ship: false },
  wave: { ship: false },
  energyBelow: { value: frac(0.05, 0.95, 0.25), ship: false },
  shieldBelow: { value: frac(0.05, 0.9, 0.2), ship: false },
  storm: { ship: false },
  asteroidFarther: { value: kms(5, 100, 5, 30), ship: true },
  carrierFarther: { value: kms(0, 60, 5, 15), ship: true },
  always: { ship: false }
};
var ACTION_DEFS = {
  stance: { unlock: "fightersEscortOnWave", classes: SHIP_CLASSES },
  fallBack: { unlock: "bargeFallBack", classes: SHIP_CLASSES },
  unloadAtBarge: { unlock: "droneUnloadAtBarge", classes: ["drone"] },
  callHauler: { unlock: "bargeCallHauler", classes: ["barge"] },
  park: { unlock: "haulerPark", classes: ["hauler"] },
  recall: { unlock: "recallOnLowShields", classes: SHIP_CLASSES },
  shelter: { unlock: "harvesterStormShelter", classes: ["harvester"] },
  reserveWarp: { unlock: "reserveWarpEnergy", classes: null }
};
var STANCE_SWITCHES = [
  "engagement:aggressive",
  "engagement:defensive",
  "engagement:escort",
  "engagement:passive",
  "underFire:stand",
  "underFire:retreatHull",
  "underFire:retreatCargo",
  "mining:greedy",
  "mining:safe"
];
var preset = (scope, when, then, param) => ({ card: { scope, when, then }, param });
var cls = (c) => ({ kind: "class", cls: c });
var FLEET = { kind: "fleet" };
var ALWAYS = [{ kind: "always" }];
var PRESETS = {
  fightersEscortOnWave: preset(cls("fighter"), [{ kind: "wave" }], {
    kind: "stance",
    to: "engagement:escort"
  }),
  bargeCallHauler: preset(
    cls("barge"),
    [{ kind: "cargoAbove", value: 0.8 }],
    { kind: "callHauler" },
    0
  ),
  bargeFallBack: preset(cls("barge"), [{ kind: "pirateWithin", value: 28 }], {
    kind: "fallBack"
  }),
  droneUnloadAtBarge: preset(
    cls("drone"),
    [{ kind: "carrierFarther", value: 15 }],
    { kind: "unloadAtBarge" },
    0
  ),
  haulerPark: preset(cls("hauler"), ALWAYS, { kind: "park" }),
  recallOnLowShields: preset(
    FLEET,
    [{ kind: "shieldBelow", value: 0.2 }, { kind: "pirateWithin" }],
    { kind: "recall" },
    0
  ),
  reserveWarpEnergy: preset(FLEET, ALWAYS, { kind: "reserveWarp" }),
  harvesterStormShelter: preset(cls("harvester"), [{ kind: "storm" }], {
    kind: "shelter"
  })
};
var STARTER_RULES = ["droneUnloadAtBarge", "bargeCallHauler", "haulerPark"];
var TIER_NAMES = {
  1: "Starter",
  2: "Frontier",
  3: "Deep space"
};
var ORE_BY_TIER = {
  1: [
    { name: "Ferrite", value: 1, weight: 6 },
    { name: "Silicate", value: 2, weight: 3 },
    { name: "Cobaltite", value: 4, weight: 1 }
  ],
  2: [
    { name: "Cobaltite", value: 4, weight: 5 },
    { name: "Iridium", value: 8, weight: 3 },
    { name: "Palladium", value: 14, weight: 1 }
  ],
  3: [
    { name: "Palladium", value: 14, weight: 4 },
    { name: "Xenotite", value: 28, weight: 3 },
    { name: "Void crystal", value: 60, weight: 1 }
  ]
};
var ZONE_UNLOCKS = {
  1: ["drone", "barge", "hauler", "scout"],
  2: ["fighter", "repair"],
  3: []
};
var ZONE_RULE_UNLOCKS = {
  1: STARTER_RULES,
  2: ["fightersEscortOnWave", "bargeFallBack", "recallOnLowShields", "reserveWarpEnergy"],
  3: ["harvesterStormShelter"]
};
var ENERGY_MAX = 1e3;
var SOLAR_RATE = 12;
var SOLAR_CAPACITY_EXP = 0.5;
var REFINE_RATE = 12;
var refineRate = (level) => REFINE_RATE * (1 + 0.5 * level);
var REFINERY_COST = (level) => Math.round(600 * Math.pow(2.2, level));
var MAX_REFINERY = 8;
var REFINE_ENERGY = 0.35;
var REFINE_ENERGY_STEP = 0.93;
var FUSION_RATE = 25;
var FUSION_H2 = 0.5;
var HANGAR_UPKEEP = (index) => 0.03 * Math.pow(1.9, index);
var SHIP_UPKEEP = {
  drone: 6e-3,
  barge: 0.04,
  hauler: 0.02,
  fighter: 0.02,
  scout: 0.01,
  repair: 0.02,
  harvester: 0.03
};
var SHIELD_REGEN = 0.03;
var SHIELD_REGEN_ENERGY_PER_HP = 0.4;
var WARP_CHARGE = 15;
var warpCost = (from, to, mult = 1) => Math.round((250 + 150 * Math.abs(from - to)) * mult);
var WARP_H2_PER_ENERGY = 0.1;
var warpPayment = (cost, energy, h2) => {
  const e = Math.min(cost, Math.max(0, energy));
  const gap = cost - e;
  const need = Math.ceil(gap * WARP_H2_PER_ENERGY);
  return h2 + 1e-9 < need ? null : { energy: e, h2: need };
};
var TURRETS = {
  pd: { range: 26, damage: 6, period: 0.25, tracking: 1 },
  heavy: { range: 55, damage: 16, period: 0.9, tracking: 0.3 }
};
var TURRET_DAMAGE_PER_LEVEL = 0.15;
var TURRET_RANGE_PER_LEVEL = 0.2;
var PD_ARC = Math.PI;
var HEAVY_ARC = Math.PI / 3;
var FIGHTER_TRACKING = 0.75;
var HULLS = {
  standard: {
    name: "Standard carrier",
    blurb: "Balanced",
    start: ["launch", "cargo"],
    slots: 6,
    newSlots: 4,
    hull: 2e3,
    energy: 1,
    refinery: 1,
    warpCharge: 1,
    warpCost: 1,
    shield: 1,
    turrets: [{ kind: "pd", bearing: 0, arc: PD_ARC }],
    tier: 1
  },
  light: {
    name: "Light carrier",
    blurb: "Fast, cheap warps; one hangar to start; frail",
    start: ["launch"],
    slots: 6,
    newSlots: 4,
    hull: 1200,
    energy: 0.8,
    refinery: 0.8,
    warpCharge: 0.5,
    warpCost: 0.6,
    shield: 1,
    turrets: [{ kind: "pd", bearing: 0, arc: PD_ARC }],
    tier: 2
  },
  fleet: {
    name: "Fleet carrier",
    blurb: "Three hangars to start, big energy pool; slow warps",
    start: ["launch", "cargo", "launch"],
    slots: 6,
    newSlots: 6,
    hull: 2600,
    energy: 1.4,
    refinery: 1,
    warpCharge: 1.3,
    warpCost: 1.3,
    shield: 1,
    turrets: [
      { kind: "pd", bearing: 0, arc: PD_ARC },
      { kind: "pd", bearing: Math.PI, arc: PD_ARC }
    ],
    tier: 2
  },
  mining: {
    name: "Mining mothership",
    blurb: "Double refinery throughput; small hangars",
    start: ["launch", "cargo"],
    slots: 4,
    newSlots: 3,
    hull: 2e3,
    energy: 1.2,
    refinery: 2,
    warpCharge: 1.2,
    warpCost: 1.2,
    shield: 1,
    turrets: [{ kind: "pd", bearing: 0, arc: PD_ARC }],
    tier: 3
  },
  bastion: {
    name: "Bastion",
    blurb: "Heavy hull, shields regenerate twice as fast; weak refinery",
    start: ["launch", "cargo"],
    slots: 5,
    newSlots: 4,
    hull: 3500,
    energy: 1.5,
    refinery: 0.7,
    warpCharge: 1.5,
    warpCost: 1.4,
    shield: 2,
    turrets: [
      { kind: "pd", bearing: 0, arc: PD_ARC },
      { kind: "pd", bearing: Math.PI, arc: PD_ARC },
      { kind: "heavy", bearing: 0, arc: HEAVY_ARC }
    ],
    tier: 3
  }
};
var HULL_IDS = Object.keys(HULLS);
var REFIT_COST = 5e3;
var WAVE_INTERVAL = (tier) => tier >= 3 ? 70 : 110;
var WAVE_WARNING = 15;
var PIRATE_BASE = { hull: 45, damage: 5, speed: 9 };
var PIRATE_TYPES = {
  interceptor: {
    name: "Interceptor",
    hull: 0.7,
    damage: 0.8,
    speed: 1.5,
    evasion: 0.45,
    tracking: 0.8,
    carrierBias: 0.8
  },
  gunship: {
    name: "Gunship",
    hull: 1,
    damage: 1,
    speed: 1,
    evasion: 0.15,
    tracking: 0.6,
    carrierBias: 1
  },
  bomber: {
    name: "Bomber",
    hull: 1.8,
    damage: 1.6,
    speed: 0.7,
    evasion: 0,
    tracking: 0.4,
    carrierBias: 2.2
  }
};
var WAVE_INTERCEPTOR_CHANCE = 0.35;
var WAVE_BOMBER_DISTANCE = 4;
var WAVE_BOMBER_CHANCE_FAR = 0.15;
var WAVE_BOMBER_CHANCE_DEEP = 0.3;
var WAVE_SIZE_BASE = 1;
var WAVE_SIZE_PER_DISTANCE = 0.7;
var WAVE_SIZE_PER_TIER = 2;
var HEAT_CARGO_PER_TIER = 2500;
var HEAT_FACTOR_CAP = 1.5;
var PIRATE_HULL_PER_DISTANCE = 0.25;
var PIRATE_DAMAGE_PER_DISTANCE = 0.15;
var PIRATE_SPAWN_RADIUS = 110;
var PIRATE_SPAWN_JITTER = 10;
var PIRATE_SPAWN_HEIGHT = 6;
var WAVE_INTERVAL_JITTER = [0.8, 1.2];
var STORM_DURATION = 20;
var STORM_GAP = [120, 220];
var ESCORT_NEAR = 18;
var ESCORT_ATTACKER_RANGE = 40;
var DEFENSIVE_VICTIM_RANGE = 20;
var AGGRESSIVE_CARRIER_SENSOR_MULT = 1.5;
var ESCORT_ORBIT_RADIUS = 5;
var AGGRESSIVE_ORBIT_RADIUS = 32;
var PATROL_ORBIT_RADIUS = 12;
var SCOUT_ORBIT_RADIUS = 75;
var SCRAP_REFUND = 0.5;
var ORE_VALUE_DISTANCE_SCALE = 140;
var H2_STORM_RADIUS = 45;
var H2_STORM_DPS = 3;
var H2_STORM_YIELD = 2;
var GAS_PIRATE_HARVESTER_BIAS = 3;
var RP_DIVISOR = 5e5;
var RP_PER_MARK = 0.15;
var OFFLINE_CAP_S = 12 * 3600;
var MODULES = {
  laser: {
    name: "Mining laser",
    short: "Laser",
    desc: "+30 % mining and skimming rate; fighters +20 % damage",
    cost: 160,
    fits: ["drone", "harvester", "fighter"],
    tier: 1
  },
  drill: {
    name: "Core drill",
    short: "Drill",
    desc: "Mined ore is worth +15 %",
    cost: 180,
    fits: ["drone"],
    tier: 1
  },
  tractor: {
    name: "Tractor beam",
    short: "Tractor",
    desc: "+25 % speed",
    cost: 120,
    fits: ["drone", "barge", "hauler", "scout", "repair", "harvester"],
    tier: 1
  },
  shield: {
    name: "Shield emitter",
    short: "Shield",
    desc: "-35 % damage taken",
    cost: 150,
    fits: ["drone", "barge", "hauler", "fighter", "scout", "repair", "harvester"],
    tier: 2
  },
  compressor: {
    name: "Ore compressor",
    short: "Compr.",
    desc: "+40 % cargo hold",
    cost: 140,
    fits: ["drone", "barge", "hauler", "harvester"],
    tier: 1
  }
};
var MODULE_IDS = Object.keys(MODULES);
var MODULE_SLOTS = {
  drone: 1,
  barge: 2,
  hauler: 1,
  fighter: 2,
  scout: 1,
  repair: 1,
  harvester: 2
};
var LASER_RATE = 1.3;
var LASER_DAMAGE = 1.2;
var DRILL_VALUE = 1.15;
var TRACTOR_SPEED = 1.25;
var SHIELD_TAKEN = 0.65;
var COMPRESSOR_CARGO = 1.4;
function moduleLocked(id, cls2, furthestTier) {
  const m = MODULES[id];
  if (!m.fits.includes(cls2)) return `${m.name} does not fit a ${SHIP_STATS[cls2].short}`;
  if (furthestTier < m.tier) return `${m.name}s: ${tierHint(m.tier)}`;
  return null;
}
var SURVEY_RADIUS = 8;
var VEIN_SCAN_RADIUS = 18;
var VEIN_VALUE_SHARE = 0.5;
var VEIN_BONUS = 1.5;

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/research.ts
var SOFTCAP_STEP = 0.08;
var SCALE_HULL_ARMOR = 0.15;
var SCALE_HULL_DRONE = 0.3;
var SCALE_HULL_HAULER = 0.4;
var SCALE_HULL_FIGHTER = 0.25;
var SCALE_HULL_HARVESTER = 0.3;
var SCALE_HULL_FRAME = 0.12;
var SCALE_HULL_BARGEBAYFLAT = 1.5;
var SCALE_HULL_HAULERARMORFLAT = 0.6;
var SCALE_ENERGY_CAPACITY = 0.25;
var SCALE_ENERGY_REACTOR = 0.1;
var SCALE_ENERGY_VOIDREFINING = 0.25;
var SCALE_ENERGY_SOLAR = 0.2;
var SCALE_ENERGY_LAUNCHINTERVAL = 0.08;
var SCALE_ENERGY_WARPCHARGE = 0.15;
var SCALE_ENERGY_JUMPCOST = 0.05;
var SCALE_CARGO_BARGE = 0.2;
var SCALE_CARGO_DRONE = 0.2;
var SCALE_CARGO_HAULER = 0.25;
var SCALE_CARGO_HARVESTER = 0.25;
var SCALE_SPEED_HAULER = 0.12;
var SCALE_SPEED_DRONE = 0.15;
var SCALE_SPEED_BARGE = 0.25;
var SCALE_SPEED_SCOUT = 0.25;
var SCALE_SPEED_REPAIR = 0.25;
var SCALE_SPEED_HARVESTER = 0.2;
var SCALE_SPEED_DRIFT = 0.2;
var SCALE_COMBAT_DAMAGE = 0.15;
var SCALE_COMBAT_FIGHTERACEFLAT = 1.25;
var SCALE_COMBAT_FIGHTERRANGE = 0.2;
var SCALE_COMBAT_BARGESHELL = 0.25;
var SCALE_COMBAT_STORMSHIELDING = 0.3;
var SCALE_COMBAT_WARNINGPERSENSORS = 5;
var SCALE_COMBAT_WARNINGPERRELAY = 10;
var SCALE_MINING_YIELD = 0.15;
var SCALE_MINING_SWARMPERDRONE = 0.1;
var SCALE_MINING_SWARMCAP = 0.5;
var SCALE_REPAIR_FIELD = 0.3;
var SCALE_REPAIR_BEAM = 0.25;
var SCALE_WORLD_RARECHANCE = 0.04;
var SCALE_WORLD_RAREVALUEFLAT = 2.5;
var SCALE_WORLD_RICHVALUE = 0.1;
var SCALE_WORLD_SCOUTSURVEY = 0.5;
var SCALE_WORLD_STARTCREDITS = 250;
var SCALE_WORLD_RESERVECD = 0.2;
var SCALE_WORLD_DEEPFABRICATION = 0.15;
var SCALE_BOARD_CATAPULT = 0.2;
var SCALE_BOARD_SENSOR = 0.25;
var SCALE_BOARD_DISPATCH = 0.3;
var SCALE_CARD_SLOTS = 2;
var SCALE_DEEP_SCAN = 0.25;
var SCALE_SHIELD_BUFFER = 0.25;
var SCALE_HULL_REGEN = 0.02;
function softcap(level, cap) {
  return cap * (1 - Math.pow(1 - SOFTCAP_STEP, level));
}
var geo = (base, ratio) => (lvl2) => Math.ceil(base * ratio ** lvl2);
var lin = (base, step) => (lvl2) => base + step * lvl2;
var RESEARCH = [
  // Global branches carry the steady incremental growth.
  {
    id: "bargeCap",
    branch: "Logistics",
    name: "Compression",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "haulSpeed",
    branch: "Logistics",
    name: "Hauler thrusters",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "yield",
    branch: "Mining",
    name: "Drill heads",
    maxLevel: 8,
    cost: lin(1, 1)
  },
  {
    id: "droneCargo",
    branch: "Mining",
    name: "Drone holds",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "rich",
    branch: "Mining",
    name: "Vein mapping",
    maxLevel: 5,
    cost: lin(2, 2),
    requires: "yield"
  },
  {
    id: "damage",
    branch: "Combat",
    name: "Pulse lasers",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "turretDamage",
    branch: "Combat",
    name: "Turret capacitors",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "turretRange",
    branch: "Combat",
    name: "Fire control",
    maxLevel: 3,
    cost: lin(1, 1),
    requires: "turretDamage"
  },
  {
    id: "armor",
    branch: "Combat",
    name: "Composite armor",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    // Emergency shield buffer (#245): a deeper pool before hull takes damage.
    id: "emergencyShield",
    branch: "Combat",
    name: "Emergency shields",
    maxLevel: 3,
    cost: lin(2, 2)
  },
  {
    id: "repair",
    branch: "Combat",
    name: "Field repair",
    maxLevel: 3,
    cost: lin(1, 2)
  },
  {
    id: "energyCap",
    branch: "Carrier",
    name: "Capacitors",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "solar",
    branch: "Carrier",
    name: "Solar sails",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "warpCharge",
    branch: "Carrier",
    name: "Jump spool",
    maxLevel: 3,
    cost: lin(2, 1)
  },
  {
    id: "fusion",
    branch: "Carrier",
    name: "Fusion reactor",
    maxLevel: 1,
    cost: () => 4
  },
  {
    id: "slots",
    branch: "Carrier",
    name: "Hangar frames",
    maxLevel: 3,
    cost: lin(2, 2)
  },
  {
    // More room for condition/action cards (#245); the Admiralty charter adds its own share.
    id: "doctrineSlots",
    branch: "Carrier",
    name: "Doctrine expansion",
    maxLevel: 2,
    cost: lin(3, 3)
  },
  {
    // Unlocks and amplifies the positional hangar-board synergies (#244).
    id: "boardMastery",
    branch: "Carrier",
    name: "Board mastery",
    maxLevel: 2,
    cost: lin(3, 3)
  },
  {
    id: "startCredits",
    branch: "Carrier",
    name: "Venture capital",
    maxLevel: 5,
    cost: lin(1, 1)
  },
  {
    id: "reserveDrone",
    branch: "Reserves",
    name: "Drone reserve",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "reserveFighter",
    branch: "Reserves",
    name: "Fighter reserve",
    maxLevel: 3,
    cost: lin(2, 2)
  },
  {
    id: "reserveCd",
    branch: "Reserves",
    name: "Fabricator",
    maxLevel: 3,
    cost: lin(2, 1),
    requires: "reserveDrone"
  },
  {
    id: "rare",
    branch: "Mining",
    name: "Rare strikes",
    maxLevel: 5,
    cost: lin(2, 1),
    requires: "yield"
  },
  {
    id: "sublight",
    branch: "Carrier",
    name: "Sublight drive",
    maxLevel: 4,
    cost: lin(1, 1)
  },
  {
    id: "reserveBarge",
    branch: "Reserves",
    name: "Barge reserve",
    maxLevel: 2,
    cost: lin(3, 3)
  },
  {
    id: "reserveHauler",
    branch: "Reserves",
    name: "Hauler reserve",
    maxLevel: 2,
    cost: lin(2, 2)
  },
  // Automation is the reward for research: the fleet starts running itself.
  {
    id: "tactics",
    branch: "Automation",
    name: "Tactical doctrine",
    maxLevel: 1,
    cost: () => 2
  },
  {
    id: "autoRebuild",
    branch: "Automation",
    name: "Replacement orders",
    maxLevel: 1,
    cost: () => 3
  },
  {
    id: "autoBuy",
    branch: "Automation",
    name: "Fleet requisition",
    maxLevel: 1,
    cost: () => 4,
    requires: "autoRebuild"
  },
  // Deep-space research: only for fleets that made it to tier 3 this run.
  {
    id: "voidRefining",
    branch: "Carrier",
    name: "Void refining",
    maxLevel: 3,
    cost: lin(4, 2),
    tier: 3
  },
  {
    id: "stormShielding",
    branch: "Combat",
    name: "Storm shielding",
    maxLevel: 2,
    cost: lin(3, 2),
    tier: 3
  },
  {
    id: "deepFabrication",
    branch: "Reserves",
    name: "Deep fabrication",
    maxLevel: 2,
    cost: lin(4, 2),
    requires: "reserveCd",
    tier: 3
  },
  // Per-class branches feed build identity on the hangar board.
  {
    id: "droneSwarm",
    branch: "drone",
    name: "Swarm logic",
    maxLevel: 1,
    cost: () => 3
  },
  {
    id: "bargeBay",
    branch: "barge",
    name: "Barge drone bay",
    maxLevel: 1,
    cost: () => 3
  },
  {
    id: "haulerArmor",
    branch: "hauler",
    name: "Armored holds",
    maxLevel: 1,
    cost: () => 2
  },
  {
    id: "fighterAce",
    branch: "fighter",
    name: "Ace wings",
    maxLevel: 1,
    cost: () => 3
  },
  {
    id: "scoutRelay",
    branch: "scout",
    name: "Sensor relay",
    maxLevel: 1,
    cost: () => 2
  },
  {
    id: "repairNano",
    branch: "repair",
    name: "Nano swarm",
    maxLevel: 1,
    cost: () => 3
  },
  {
    id: "droneSpeed",
    branch: "drone",
    name: "Ion drives",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "droneHull",
    branch: "drone",
    name: "Hardened drills",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "bargeThrust",
    branch: "barge",
    name: "Barge thrusters",
    maxLevel: 2,
    cost: lin(2, 1)
  },
  {
    id: "bargeShell",
    branch: "barge",
    name: "Reinforced shell",
    maxLevel: 2,
    cost: lin(2, 2)
  },
  {
    id: "haulerHold",
    branch: "hauler",
    name: "Extended holds",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "haulerHull",
    branch: "hauler",
    name: "Bulkheads",
    maxLevel: 2,
    cost: lin(1, 1)
  },
  {
    id: "fighterRange",
    branch: "fighter",
    name: "Long-range optics",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "fighterHull",
    branch: "fighter",
    name: "Ablative plating",
    maxLevel: 3,
    cost: lin(1, 2)
  },
  {
    id: "scoutSpeed",
    branch: "scout",
    name: "Scout engines",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "scoutSurvey",
    branch: "scout",
    name: "Deep survey",
    maxLevel: 1,
    cost: () => 3
  },
  {
    // Wider survey and vein scan radius for scouts (#245).
    id: "deepScan",
    branch: "scout",
    name: "Deep scan",
    maxLevel: 2,
    cost: lin(2, 2)
  },
  {
    id: "repairBeam",
    branch: "repair",
    name: "Focused beams",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "repairSpeed",
    branch: "repair",
    name: "Repair thrusters",
    maxLevel: 3,
    cost: lin(1, 1)
  },
  {
    id: "harvestCargo",
    branch: "harvester",
    name: "Larger tanks",
    maxLevel: 3,
    cost: lin(1, 1),
    requires: "fusion"
  },
  {
    id: "harvestSpeed",
    branch: "harvester",
    name: "Skimmer thrusters",
    maxLevel: 3,
    cost: lin(1, 1),
    requires: "fusion"
  },
  {
    id: "harvestHull",
    branch: "harvester",
    name: "Gas-proof hull",
    maxLevel: 2,
    cost: lin(1, 2),
    requires: "fusion"
  },
  // Carrier frame, reactor, bays and sensors (#67): improve the hull class stats.
  {
    id: "frame",
    branch: "Carrier",
    name: "Reinforced frame",
    maxLevel: 5,
    cost: lin(2, 1)
  },
  {
    // Slow carrier hull regeneration between waves (#245).
    id: "hullRegen",
    branch: "Carrier",
    name: "Self-healing plating",
    maxLevel: 3,
    cost: lin(3, 2)
  },
  {
    id: "reactor",
    branch: "Carrier",
    name: "Reactor tuning",
    maxLevel: 5,
    cost: lin(2, 1)
  },
  {
    id: "bays",
    branch: "Carrier",
    name: "Catapult bays",
    maxLevel: 4,
    cost: lin(2, 2),
    requires: "slots"
  },
  {
    id: "sensors",
    branch: "Carrier",
    name: "Long-range sensors",
    maxLevel: 4,
    cost: lin(2, 1)
  },
  // Repeatable sinks (#64): unlimited levels, geometric cost, diminishing returns.
  {
    id: "deepYield",
    branch: "Mining",
    name: "Deep-core drilling",
    maxLevel: Infinity,
    cost: geo(10, 1.25),
    repeat: {
      base: "yield",
      cap: 1,
      label: (e) => `+${pct(e)} % mining yield`
    }
  },
  {
    id: "deepEnergy",
    branch: "Carrier",
    name: "Superconducting banks",
    maxLevel: Infinity,
    cost: geo(10, 1.25),
    repeat: {
      base: "energyCap",
      cap: 1,
      label: (e) => `+${pct(e)} % energy capacity`
    }
  },
  {
    id: "deepLaunch",
    branch: "Carrier",
    name: "Catapult rails",
    maxLevel: Infinity,
    cost: geo(10, 1.25),
    // No finite node touches launch speed; Hangar frames is the closest hangar node.
    repeat: {
      base: "slots",
      cap: 0.5,
      label: (e) => `\u2212${pct(e)} % launch interval`
    }
  }
];
function pct(e) {
  return (e * 100).toFixed(1);
}
function repeatEffect(s, id) {
  const r = RESEARCH_BY_ID[id]?.repeat;
  return r ? softcap(lvl(s, id), r.cap) : 0;
}
function researchLocked(s, node) {
  if (node.requires && lvl(s, node.requires) === 0) return true;
  const base = node.repeat && RESEARCH_BY_ID[node.repeat.base];
  return !!base && lvl(s, base.id) < base.maxLevel;
}
var RESEARCH_BY_ID = Object.fromEntries(RESEARCH.map((r) => [r.id, r]));
function lvl(s, id) {
  return s.researchLevels[id] ?? 0;
}
var RESERVE_SPECS = [
  ["drone", "reserveDrone", 2, 120],
  ["fighter", "reserveFighter", 1, 300],
  ["barge", "reserveBarge", 1, 480],
  ["hauler", "reserveHauler", 1, 300]
];
var reserveScratch = [
  ["drone", 0, 0],
  ["fighter", 0, 0],
  ["barge", 0, 0],
  ["hauler", 0, 0]
];
function reserveCd(s) {
  let mult = 1;
  for (const h of s.hangars) {
    const m = HANGAR_TYPES[h.type].rebuildMult;
    if (m !== void 0 && m < mult) mult = m;
  }
  return (1 - SCALE_WORLD_RESERVECD * lvl(s, "reserveCd")) * (1 - SCALE_WORLD_DEEPFABRICATION * lvl(s, "deepFabrication")) * mult;
}
function reserveDefsView(s) {
  const cd = reserveCd(s);
  for (let i = 0; i < RESERVE_SPECS.length; i++) {
    const [cls2, node, mult, baseCd] = RESERVE_SPECS[i];
    reserveScratch[i][0] = cls2;
    reserveScratch[i][1] = mult * lvl(s, node);
    reserveScratch[i][2] = baseCd * cd;
  }
  return reserveScratch;
}
function canBuyResearch(s, id) {
  const node = RESEARCH_BY_ID[id];
  if (!node) return false;
  const l = lvl(s, id);
  if (l >= node.maxLevel) return false;
  if (researchLocked(s, node)) return false;
  if (node.tier && s.stats.furthestTier < node.tier) return false;
  return s.research >= node.cost(l);
}
function buyResearch(s, id) {
  if (!canBuyResearch(s, id)) return false;
  const node = RESEARCH_BY_ID[id];
  s.research -= node.cost(lvl(s, id));
  s.researchLevels[id] = lvl(s, id) + 1;
  if (id === "fusion" && !s.unlocked.includes("harvester")) s.unlocked.push("harvester");
  if (id === "frame") {
    const c = s.carrier;
    const max = carrierMaxHull(s);
    c.hull += max - c.maxHull;
    c.maxHull = max;
  }
  if (id === "tactics") for (const rid of ZONE_RULE_UNLOCKS[2]) unlockRule(s, rid);
  return true;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/admiralty.ts
var pct2 = (e) => Math.round(e * 100);
var ADMIRALTY_UPGRADES = [
  {
    // Id kept from when it raised mining yield, so saves keep their levels (#214).
    id: "admYield",
    name: "Prospecting Charter",
    desc: "Ore value of new asteroids, diminishing toward +100 %",
    base: 1,
    ratio: 1.6,
    cap: 1,
    label: (e) => `+${pct2(e)} % ore value`
  },
  {
    id: "admEnergy",
    name: "Reactor Refit",
    desc: "Carrier energy capacity (and with it solar), diminishing toward +100 %",
    base: 2,
    ratio: 1.7,
    cap: 1,
    label: (e) => `+${pct2(e)} % energy capacity`
  },
  {
    id: "admCredits",
    name: "Founders Grant",
    desc: "Credits at the start of each run, diminishing toward +5000",
    base: 1,
    ratio: 1.8,
    cap: 5e3,
    label: (e) => `+${Math.round(e)} starting credits`
  },
  // Finite, transformative unlocks (#245). They keep their ids in the existing `admiralty` record,
  // so no new save field is needed; finite ones scale linearly instead of soft-capping.
  {
    id: "admDoctrine",
    name: "Doctrine Expansion",
    desc: "Two more rule card slots per level, up to six",
    base: 2,
    ratio: 2,
    cap: 6,
    maxLevel: 3,
    label: (e) => `+${Math.round(e)} card slots`
  },
  {
    id: "admCharter",
    name: "Forward Charter",
    desc: "Start every run with the Frontier charted and Tier 2 unlocked",
    base: 3,
    ratio: 2,
    cap: 1,
    maxLevel: 1,
    label: () => "Frontier charted from launch"
  },
  {
    id: "admLogistics",
    name: "Fleet Logistics",
    desc: "Supply routes transfer faster and hangars start with more slots",
    base: 2,
    ratio: 2,
    cap: 0.6,
    maxLevel: 3,
    label: (e) => `+${Math.round(e * 100)} % route transfer`
  }
];
var ADMIRALTY_BY_ID = Object.fromEntries(
  ADMIRALTY_UPGRADES.map((u) => [u.id, u])
);
function admiraltyLevel(s, id) {
  return s.admiralty[id] ?? 0;
}
function admiraltyCost(s, id) {
  const u = ADMIRALTY_BY_ID[id];
  if (!u) return Infinity;
  const l = admiraltyLevel(s, id);
  if (u.maxLevel !== void 0 && l >= u.maxLevel) return Infinity;
  return Math.ceil(u.base * u.ratio ** l);
}
function admiraltyEffect(s, id) {
  const u = ADMIRALTY_BY_ID[id];
  if (!u) return 0;
  const level = admiraltyLevel(s, id);
  return u.maxLevel === void 0 ? softcap(level, u.cap) : u.cap * level / u.maxLevel;
}
function canBuyAdmiralty(s, id) {
  const u = ADMIRALTY_BY_ID[id];
  if (!u || u.maxLevel !== void 0 && admiraltyLevel(s, id) >= u.maxLevel) return false;
  return s.marks >= admiraltyCost(s, id);
}
function buyAdmiralty(s, id) {
  if (!canBuyAdmiralty(s, id)) return false;
  s.marks -= admiraltyCost(s, id);
  s.admiralty[id] = admiraltyLevel(s, id) + 1;
  return true;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/modifiers.ts
var CHALLENGES = {
  pacifist: {
    name: "Pacifist",
    blurb: "Deliver ore without a single fighter.",
    modifiers: ["noFighters"],
    goal: 15e5,
    marks: 1,
    oreBonus: 0.05
  },
  lowPower: {
    name: "Low power",
    blurb: "Run the fleet on half the energy.",
    modifiers: ["halfEnergy"],
    goal: 25e5,
    marks: 2,
    oreBonus: 0.05
  },
  deepStart: {
    name: "Deep start",
    blurb: "Start among the pirates, with no fighters to meet them.",
    modifiers: ["deepSpace", "noFighters"],
    goal: 4e6,
    marks: 3,
    oreBonus: 0.08
  }
};
var CHALLENGE_IDS = Object.keys(CHALLENGES);
function hasModifier(s, id) {
  return s.modifiers.includes(id);
}
function shipBanned(s, cls2) {
  return cls2 === "fighter" && hasModifier(s, "noFighters") ? "Fighters are banned this run" : null;
}
function energyMult(s) {
  return hasModifier(s, "halfEnergy") ? 0.5 : 1;
}
function startSystem(s) {
  if (!hasModifier(s, "deepSpace")) return 0;
  return s.systems.find((x) => x.tier === 2)?.id ?? 0;
}
function challengeBonus(s) {
  let b = 0;
  for (const id of s.challengesDone) b += CHALLENGES[id]?.oreBonus ?? 0;
  return b;
}
function challengeProgress(s) {
  if (!s.challenge) return null;
  return Math.min(1, s.stats.oreValueDelivered / CHALLENGES[s.challenge].goal);
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/math.ts
function mulberry(seed) {
  let t = seed + 1831565813 | 0;
  const next = t;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return [((t ^ t >>> 14) >>> 0) / 4294967296, next];
}
function rand(s) {
  const [v, next] = mulberry(s.rng);
  s.rng = next;
  return v;
}
function randRange(s, a, b) {
  return a + (b - a) * rand(s);
}
function seeded(seed) {
  let st = seed | 0;
  return () => {
    const [v, n] = mulberry(st);
    st = n;
    return v;
  };
}
var v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
var copy = (a) => ({ x: a.x, y: a.y, z: a.z });
function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
function dist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
function moveToward(p, t, step, stopAt = 0) {
  const d = dist(p, t);
  if (d <= stopAt + 1e-6) return true;
  const travel = Math.min(step, d - stopAt);
  const f = travel / d;
  p.x += (t.x - p.x) * f;
  p.y += (t.y - p.y) * f;
  p.z += (t.z - p.z) * f;
  return d - travel <= stopAt + 1e-3;
}
function moveAway(p, t, step) {
  const d = dist(p, t) || 1;
  p.x += (p.x - t.x) / d * step;
  p.y += (p.y - t.y) / d * step;
  p.z += (p.z - t.z) / d * step;
}
function onSphere(r, radius, flat = 0.25) {
  const a = r() * Math.PI * 2;
  const rr = radius * Math.sqrt(r());
  return { x: Math.cos(a) * rr, y: (r() - 0.5) * radius * flat, z: Math.sin(a) * rr };
}
var clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function shortestArc(from, to) {
  const tau = Math.PI * 2;
  return ((to - from) % tau + tau + Math.PI) % tau - Math.PI;
}
function turnToward(from, to, maxStep) {
  return from + clamp(shortestArc(from, to), -maxStep, maxStep);
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/milestones.ts
var MILESTONES = [
  { at: 1, reward: "hulls", label: "All hull classes" },
  { at: 3, reward: "carrier", label: "Second carrier slot" },
  { at: 5, reward: "carrier", label: "Third carrier slot" }
];
function reachedMilestones(g) {
  return MILESTONES.filter((m) => g.lifetime.admiralties >= m.at);
}
function hullsUnlockedByMilestone(g) {
  return reachedMilestones(g).some((m) => m.reward === "hulls");
}
function carrierSlots(g) {
  return 1 + reachedMilestones(g).filter((m) => m.reward === "carrier").length;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/hangar.ts
function occupancy(s, h, byId) {
  const occ = Array.from({ length: h.slots }, () => null);
  for (const it of h.items) {
    const ship = byId ? byId.get(it.shipId) : s.ships.find((sh) => sh.id === it.shipId);
    if (!ship) continue;
    const size = SHIP_STATS[ship.cls].slots;
    for (let i = 0; i < size; i++) if (it.start + i < h.slots) occ[it.start + i] = it.shipId;
  }
  return occ;
}
function fits(s, h, cls2, start, ignoreShip = -1) {
  const size = SHIP_STATS[cls2].slots;
  if (start < 0 || start + size > h.slots) return false;
  const occ = occupancy(s, h);
  for (let i = start; i < start + size; i++)
    if (occ[i] !== null && occ[i] !== ignoreShip) return false;
  return true;
}
function firstFit(s, h, cls2) {
  for (let i = 0; i < h.slots; i++) if (fits(s, h, cls2, i)) return i;
  return -1;
}
function findSpace(s, cls2, preferred) {
  const order2 = [...s.hangars].sort(
    (a, b) => a.id === preferred ? -1 : b.id === preferred ? 1 : 0
  );
  for (const h of order2) {
    const start = firstFit(s, h, cls2);
    if (start >= 0) return { hangar: h, start };
  }
  return null;
}
function boardNeighbours(occ, shipId) {
  const idx = occ.indexOf(shipId);
  if (idx < 0) return [];
  let end = idx;
  while (end + 1 < occ.length && occ[end + 1] === shipId) end++;
  const out = [];
  if (idx > 0 && occ[idx - 1] !== null) out.push(occ[idx - 1]);
  if (end + 1 < occ.length && occ[end + 1] !== null) out.push(occ[end + 1]);
  return out;
}
function carrierStorage(s) {
  return BASE_STORAGE + s.hangars.reduce((a, h) => a + HANGAR_TYPES[h.type].storage, 0);
}
function repairSynergy(s, occ, ship, byId) {
  const adjacent = boardNeighbours(occ, ship.id).map(
    (id) => (byId ? byId.get(id) : s.ships.find((x) => x.id === id))?.cls
  );
  if ((ship.cls === "fighter" || ship.cls === "barge") && adjacent.includes("repair"))
    return { factor: 3, kind: "repair" };
  if (ship.cls === "drone" && lvl(s, "bargeBay") > 0 && adjacent.includes("barge"))
    return { factor: 2, kind: "bargeBay" };
  if (ship.cls === "repair" && (adjacent.includes("fighter") || adjacent.includes("barge")))
    return { factor: 1, kind: "boosting" };
  return null;
}
function boardBoosts(s, occ, ship, byId) {
  const mastery = lvl(s, "boardMastery");
  if (mastery <= 0) return [];
  const out = [];
  const adjacent = boardNeighbours(occ, ship.id).map(
    (id) => (byId ? byId.get(id) : s.ships.find((x) => x.id === id))?.cls
  );
  if (occ[0] === ship.id)
    out.push({ kind: "catapult", stat: "speed", factor: 1 + SCALE_BOARD_CATAPULT * mastery });
  if (adjacent.includes("scout")) {
    if (ship.cls === "drone" || ship.cls === "harvester")
      out.push({ kind: "sensorLink", stat: "mining", factor: 1 + SCALE_BOARD_SENSOR * mastery });
    else if (ship.cls === "fighter")
      out.push({ kind: "sensorLink", stat: "damage", factor: 1 + SCALE_BOARD_SENSOR * mastery });
  }
  if (ship.cls === "hauler" && adjacent.includes("barge")) {
    const factor = 1 + SCALE_BOARD_DISPATCH * mastery;
    out.push({ kind: "dispatchLink", stat: "speed", factor });
    out.push({ kind: "dispatchLink", stat: "cargo", factor });
  }
  return out;
}
var NEUTRAL = { speed: 1, cargo: 1, mining: 1, damage: 1 };
var effects = /* @__PURE__ */ new WeakMap();
function boardEffects(ship) {
  return effects.get(ship) ?? NEUTRAL;
}
function setBoardEffects(ship, boosts) {
  let e = effects.get(ship);
  if (!e) {
    e = { speed: 1, cargo: 1, mining: 1, damage: 1 };
    effects.set(ship, e);
  }
  e.speed = 1;
  e.cargo = 1;
  e.mining = 1;
  e.damage = 1;
  for (const b of boosts) {
    if (b.stat === "speed") e.speed *= b.factor;
    else if (b.stat === "cargo") e.cargo *= b.factor;
    else if (b.stat === "mining") e.mining *= b.factor;
    else if (b.stat === "damage") e.damage *= b.factor;
  }
}
function removeFromHangars(s, shipId) {
  for (const h of s.hangars) h.items = h.items.filter((it) => it.shipId !== shipId);
}
function moveShip(s, shipId, toHangar, start) {
  const ship = s.ships.find((x) => x.id === shipId);
  const target = s.hangars.find((h) => h.id === toHangar);
  if (!ship || !target) return false;
  if (!fits(s, target, ship.cls, start, shipId)) return false;
  removeFromHangars(s, shipId);
  target.items.push({ shipId, start });
  ship.hangarId = target.id;
  return true;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/economy.ts
function maxHull(s, cls2) {
  let h = SHIP_STATS[cls2].hull * (1 + SCALE_HULL_ARMOR * lvl(s, "armor"));
  if (cls2 === "barge" && lvl(s, "bargeBay") > 0) h *= SCALE_HULL_BARGEBAYFLAT;
  if (cls2 === "drone") h *= 1 + SCALE_HULL_DRONE * lvl(s, "droneHull");
  if (cls2 === "hauler") h *= 1 + SCALE_HULL_HAULER * lvl(s, "haulerHull");
  if (cls2 === "fighter") h *= 1 + SCALE_HULL_FIGHTER * lvl(s, "fighterHull");
  if (cls2 === "harvester") h *= 1 + SCALE_HULL_HARVESTER * lvl(s, "harvestHull");
  return h;
}
function carrierMaxHull(s) {
  return HULLS[s.carrier.hullClass].hull * (1 + SCALE_HULL_FRAME * lvl(s, "frame"));
}
function carrierHullRegen(s) {
  return carrierMaxHull(s) * SCALE_HULL_REGEN * lvl(s, "hullRegen");
}
function maxEnergy(s) {
  return ENERGY_MAX * energyMult(s) * capacityMult(s);
}
function capacityMult(s) {
  return HULLS[s.carrier.hullClass].energy * (1 + SCALE_ENERGY_CAPACITY * lvl(s, "energyCap")) * (1 + repeatEffect(s, "deepEnergy")) * (1 + admiraltyEffect(s, "admEnergy"));
}
function refineThroughput(s) {
  return refineRate(s.carrier.refinery) * HULLS[s.carrier.hullClass].refinery * (1 + SCALE_ENERGY_REACTOR * lvl(s, "reactor")) * (1 + SCALE_ENERGY_VOIDREFINING * lvl(s, "voidRefining"));
}
function refineEnergy(s) {
  return REFINE_ENERGY * REFINE_ENERGY_STEP ** s.carrier.refinery;
}
function jumpCost(s, from, to) {
  return warpCost(
    from,
    to,
    HULLS[s.carrier.hullClass].warpCost * (1 - SCALE_ENERGY_JUMPCOST * lvl(s, "sensors"))
  );
}
function unlockHulls(s) {
  const all = hullsUnlockedByMilestone(s);
  if (s.lifetime.prestiges < 1 && !all) return;
  for (const id of HULL_IDS)
    if ((all || HULLS[id].tier <= s.stats.furthestTier) && !s.hulls.includes(id)) s.hulls.push(id);
}
function solarRate(s) {
  return SOLAR_RATE * s.systems[s.systemId].brightness * (1 + SCALE_ENERGY_SOLAR * lvl(s, "solar")) * capacityMult(s) ** SOLAR_CAPACITY_EXP;
}
function hangarUpkeep(count) {
  let e = 0;
  for (let i = 0; i < count; i++) e += HANGAR_UPKEEP(i);
  return e;
}
function isStowed(ship) {
  return ship.mode === "docked" || ship.mode === "carried";
}
function upkeepRate(s) {
  let total = hangarUpkeep(s.hangars.length);
  for (const x of s.ships) if (!isStowed(x)) total += SHIP_UPKEEP[x.cls];
  return total;
}
function createShip(s, cls2, preferredHangar, start) {
  if (shipBanned(s, cls2)) return null;
  let hangar;
  let at = start ?? -1;
  if (preferredHangar !== void 0 && start !== void 0) {
    hangar = s.hangars.find((h) => h.id === preferredHangar);
    if (!hangar || !fits(s, hangar, cls2, start)) return null;
  } else {
    const space = findSpace(s, cls2, preferredHangar);
    if (!space) return null;
    hangar = space.hangar;
    at = space.start;
  }
  if (!hangar || at < 0) return null;
  const ship = {
    id: s.nextId++,
    cls: cls2,
    hangarId: hangar.id,
    mode: "docked",
    pos: { ...s.carrier.pos },
    hull: maxHull(s, cls2),
    cargo: 0,
    cargoValue: 0,
    h2: 0,
    targetId: -1,
    escortId: -1,
    station: null,
    bargeId: -1,
    fireCooldown: 0,
    modules: []
  };
  s.ships.push(ship);
  hangar.items.push({ shipId: ship.id, start: at });
  return ship;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/events.ts
var SEVERITY = {
  CarrierOnline: "good",
  ShipLost: "warn",
  ShipRetreating: "warn",
  PirateWaveIncoming: "warn",
  PiratesArrived: "critical",
  WaveRepelled: "good",
  StormStarted: "warn",
  StormPassed: "info",
  HazardCharted: "warn",
  VeinFound: "good",
  BargeWrecked: "warn",
  BargeFallback: "warn",
  ReserveRebuilt: "good",
  ShipRebuilt: "good",
  HangarInstalled: "good",
  WarpCharging: "warn",
  WarpCancelled: "info",
  Warped: "good",
  EmergencyJump: "critical",
  Prestiged: "good",
  Admiralty: "good",
  ChallengeStarted: "info",
  ChallengeComplete: "good",
  WelcomeBack: "good",
  Legacy: "info"
};
var LOG_CAP = 40;
var OUTBOX_CAP = 256;
function emit(s, kind, data) {
  const ev = {
    kind,
    carrierId: s.id,
    systemId: s.systemId,
    severity: SEVERITY[kind],
    t: s.time,
    count: 1,
    data
  };
  s.log.unshift(ev);
  if (s.log.length > LOG_CAP) s.log.length = LOG_CAP;
  s.events.push({ ...ev });
  if (s.events.length > OUTBOX_CAP) s.events.splice(0, s.events.length - OUTBOX_CAP);
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/costs.ts
var RETROFIT_COST = 800;
function shipCost(s, cls2) {
  const n = s.ships.filter((x) => x.cls === cls2).length;
  return Math.round(SHIP_STATS[cls2].cost * Math.pow(1.07, n));
}
function researchMult(s) {
  return 1 + RP_PER_MARK * s.lifetime.marksEarned;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/loadouts.ts
function setLoadout(s, cls2, list) {
  if (!SHIP_CLASSES.includes(cls2)) return "No such class";
  if (!Array.isArray(list) || list.length > MODULE_SLOTS[cls2]) return "Too many module slots";
  for (const m of list) {
    if (m === null) continue;
    if (typeof m !== "string" || !Object.hasOwn(MODULES, m)) return "Unknown module";
    if (!MODULES[m].fits.includes(cls2)) return "Module does not fit this class";
  }
  s.loadouts[cls2] = [...list];
  return null;
}
function fitLoadout(s, ship, floor = 0) {
  const list = s.loadouts[ship.cls];
  if (!list || ship.mode !== "docked") return 0;
  let spent = 0;
  const fitted = [];
  for (let i = 0; i < MODULE_SLOTS[ship.cls]; i++) {
    const want = i < list.length ? list[i] : ship.modules[i] ?? null;
    if (want === null) continue;
    const have = ship.modules[i];
    if (have === want) {
      fitted.push(want);
      continue;
    }
    if (moduleLocked(want, ship.cls, s.stats.furthestTier)) {
      if (have) fitted.push(have);
      continue;
    }
    const cost = MODULES[want].cost;
    if (s.credits - cost < floor) {
      if (have) fitted.push(have);
      continue;
    }
    s.credits -= cost;
    spent += cost;
    fitted.push(want);
  }
  ship.modules = fitted;
  return spent;
}
function applyLoadout(s, cls2) {
  let n = 0;
  for (const ship of s.ships)
    if (ship.cls === cls2 && ship.mode === "docked") {
      fitLoadout(s, ship);
      n++;
    }
  return n;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/automation.ts
var AUTOMATION_INTERVAL = 1;
var autoBuyUnlocked = (s) => lvl(s, "autoBuy") > 0;
var autoRebuildUnlocked = (s) => lvl(s, "autoRebuild") > 0;
var engagementUnlocked = (s) => s.unlocked.includes("fighter") || lvl(s, "tactics") > 0;
function queueRebuild(s, ship) {
  if (!s.automation.autoRebuild || !autoRebuildUnlocked(s)) return;
  s.rebuildQueue.push({ cls: ship.cls, hangarId: ship.hangarId });
  trimQueue(s);
}
var rebuildQueueCap = (s) => s.hangars.reduce((n, h) => n + h.slots, 0);
function trimQueue(s) {
  const q = s.rebuildQueue;
  const extra = q.length - rebuildQueueCap(s);
  if (extra > 0) q.splice(0, extra);
}
function tryBuy(s, cls2, hangarId) {
  if (!s.unlocked.includes(cls2)) return false;
  const cost = shipCost(s, cls2);
  if (s.credits - cost < s.automation.creditFloor) return false;
  const h = s.hangars.find((x) => x.id === hangarId);
  if (!h || firstFit(s, h, cls2) < 0) return false;
  const ship = createShip(s, cls2, hangarId);
  if (!ship) return false;
  s.credits -= cost;
  fitLoadout(s, ship, s.automation.creditFloor);
  return true;
}
function automation(s, dt) {
  const a = s.automation;
  s.automationTimer -= dt;
  if (s.automationTimer > 0) return;
  s.automationTimer = AUTOMATION_INTERVAL;
  if (!a.autoRebuild) s.rebuildQueue.length = 0;
  else trimQueue(s);
  if (a.autoRebuild && autoRebuildUnlocked(s)) {
    const q = s.rebuildQueue;
    while (q.length > 0) {
      const next = q[0];
      if (shipBanned(s, next.cls)) {
        q.shift();
        continue;
      }
      const home = s.hangars.some((h) => h.id === next.hangarId) ? next.hangarId : s.hangars[0].id;
      const fits2 = s.hangars.some((h) => firstFit(s, h, next.cls) >= 0);
      if (!fits2) {
        q.shift();
        continue;
      }
      const cost = shipCost(s, next.cls);
      if (!s.unlocked.includes(next.cls) || s.credits - cost < a.creditFloor) break;
      const ship = createShip(s, next.cls, home);
      if (!ship) break;
      s.credits -= cost;
      fitLoadout(s, ship, a.creditFloor);
      q.shift();
      emit(s, "ShipRebuilt", { cls: next.cls, cost });
    }
  }
  if (a.autoBuy && autoBuyUnlocked(s)) {
    const owned = /* @__PURE__ */ new Map();
    for (const x of s.ships) {
      const k = `${x.hangarId}:${x.cls}`;
      owned.set(k, (owned.get(k) ?? 0) + 1);
    }
    for (const h of s.hangars) {
      for (const cls2 of SHIP_CLASSES) {
        const want = h.target[cls2] ?? 0;
        if (want <= 0) continue;
        const key = `${h.id}:${cls2}`;
        if ((owned.get(key) ?? 0) >= want) continue;
        if (tryBuy(s, cls2, h.id)) {
          owned.set(key, (owned.get(key) ?? 0) + 1);
          break;
        }
      }
    }
  }
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/doctrine.ts
function baseStance(s, ship) {
  const hangar = s.hangars.find((h) => h.id === ship.hangarId);
  return { ...s.doctrine.fleet, ...s.doctrine.byClass[ship.cls], ...hangar?.stance };
}
function applySwitch(st, to) {
  const [axis, value] = to.split(":");
  st[axis] = value;
}
function effectiveStance(s, ship, card2 = stanceCard(s, ship)) {
  const st = baseStance(s, ship);
  if (card2?.then.to) applySwitch(st, card2.then.to);
  if (!s.unlocked.includes("fighter") && st.engagement !== "passive") {
    st.engagement = "defensive";
  }
  return st;
}
function stanceCard(s, ship) {
  const list = compileCards(s, {}).stance;
  const h = ship.hold;
  return firing(s, list, ship) ?? (h && h.until > s.time ? list.find((c) => c.id === h.card) ?? null : null);
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/spatial.ts
var GRID_LIMIT = 4e3;
var PointGrid = class {
  constructor(cell) {
    this.cell = cell;
  }
  cell;
  minX = 0;
  minZ = 0;
  nx = 0;
  nz = 0;
  /** `items[start[c] .. start[c + 1])` are the point indices in cell `c`. */
  start = new Int32Array(2);
  items = new Int32Array(0);
  cellOf = new Int32Array(0);
  cursor = new Int32Array(0);
  build(points) {
    const n = points.length;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < n; i++) {
      const p = points[i].pos;
      if (!(Math.abs(p.x) <= GRID_LIMIT && Math.abs(p.z) <= GRID_LIMIT)) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    if (minX > maxX) minX = maxX = minZ = maxZ = 0;
    this.minX = minX;
    this.minZ = minZ;
    this.nx = Math.floor((maxX - minX) / this.cell) + 1;
    this.nz = Math.floor((maxZ - minZ) / this.cell) + 1;
    const cells = this.nx * this.nz;
    if (this.start.length < cells + 1) this.start = new Int32Array(cells + 1);
    if (this.items.length < n) {
      this.items = new Int32Array(n);
      this.cellOf = new Int32Array(n);
    }
    const start = this.start;
    start.fill(0, 0, cells + 1);
    for (let i = 0; i < n; i++) {
      const p = points[i].pos;
      const c = this.cx(p.x) + this.cz(p.z) * this.nx;
      this.cellOf[i] = c;
      start[c + 1]++;
    }
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    if (this.cursor.length < cells) this.cursor = new Int32Array(cells);
    this.cursor.set(start.subarray(0, cells));
    for (let i = 0; i < n; i++) this.items[this.cursor[this.cellOf[i]]++] = i;
  }
  /** Column of x, clamped into the grid. NaN lands in column 0. */
  cx(x) {
    const c = Math.floor((x - this.minX) / this.cell);
    return c >= this.nx ? this.nx - 1 : c > 0 ? c : 0;
  }
  /** Row of z, clamped into the grid. */
  cz(z) {
    const c = Math.floor((z - this.minZ) / this.cell);
    return c >= this.nz ? this.nz - 1 : c > 0 ? c : 0;
  }
  /**
   * Visit cells ring by ring around `p`. Before each ring `k`, `bound` receives
   * a lower bound on the distance of any point in that ring and may return
   * false to stop. `visit` gets every point index in the ring and may return
   * false to stop immediately.
   */
  rings(p, bound, visit) {
    const x0 = this.cx(p.x);
    const z0 = this.cz(p.z);
    const kMax = Math.max(x0, this.nx - 1 - x0, z0, this.nz - 1 - z0);
    for (let k = 0; k <= kMax; k++) {
      if (!bound(Math.max(0, k - 1) * this.cell)) return;
      const zLo = Math.max(0, z0 - k);
      const zHi = Math.min(this.nz - 1, z0 + k);
      for (let z = zLo; z <= zHi; z++) {
        const edgeRow = z === z0 - k || z === z0 + k;
        const step = edgeRow ? 1 : 2 * k;
        for (let x = x0 - k; x <= x0 + k; x += step) {
          if (x < 0 || x >= this.nx) continue;
          const c = x + z * this.nx;
          for (let j = this.start[c]; j < this.start[c + 1]; j++) {
            if (visit(this.items[j]) === false) return;
          }
        }
      }
    }
  }
};

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/ctx.ts
var SHIELD_HP = 600;
var CARRIER = -2;
function shieldHp(s) {
  return SHIELD_HP * (1 + SCALE_SHIELD_BUFFER * lvl(s, "emergencyShield"));
}
var CLASS_INDEX = Object.fromEntries(SHIP_CLASSES.map((c, i) => [c, i]));
var emptyByClass = () => ({
  drone: [],
  barge: [],
  hauler: [],
  fighter: [],
  scout: [],
  repair: [],
  harvester: []
});
var ctx = {
  ships: /* @__PURE__ */ new Map(),
  pirates: /* @__PURE__ */ new Map(),
  asteroids: /* @__PURE__ */ new Map(),
  miners: /* @__PURE__ */ new Map(),
  escorts: /* @__PURE__ */ new Map(),
  haulerClaims: /* @__PURE__ */ new Set(),
  byClass: emptyByClass(),
  wards: [],
  damaged: [],
  damagedBuilt: false,
  hangarOf: /* @__PURE__ */ new Map(),
  hangarInfo: /* @__PURE__ */ new Map(),
  stances: /* @__PURE__ */ new Map(),
  asteroidGrid: new PointGrid(16),
  veins: /* @__PURE__ */ new Set(),
  maxValue: 0,
  recall: false,
  recalled: /* @__PURE__ */ new Set(),
  // Filled by compileCards; cards.ts imports this module, so nothing from it runs at load.
  cards: {},
  powerShort: false,
  income: 0,
  mining: 0
};
function buildCtx(s) {
  ctx.ships.clear();
  ctx.pirates.clear();
  ctx.asteroids.clear();
  ctx.miners.clear();
  ctx.escorts.clear();
  ctx.haulerClaims.clear();
  for (const k in ctx.byClass) ctx.byClass[k].length = 0;
  ctx.wards.length = 0;
  ctx.damaged.length = 0;
  ctx.damagedBuilt = false;
  ctx.hangarOf.clear();
  ctx.hangarInfo.clear();
  ctx.stances.clear();
  ctx.income = 0;
  ctx.mining = 0;
  ctx.powerShort = false;
  for (const sh of s.ships) {
    ctx.ships.set(sh.id, sh);
    ctx.byClass[sh.cls].push(sh);
    if (sh.cls === "barge" || sh.cls === "hauler" || sh.cls === "harvester") ctx.wards.push(sh);
    if (sh.cls === "drone" && sh.targetId >= 0 && (sh.mode === "toAsteroid" || sh.mode === "mining"))
      ctx.miners.set(sh.targetId, (ctx.miners.get(sh.targetId) ?? 0) + 1);
    if (sh.cls === "fighter" && sh.escortId >= 0)
      ctx.escorts.set(sh.escortId, (ctx.escorts.get(sh.escortId) ?? 0) + 1);
    if (sh.cls === "hauler" && sh.mode === "toBarge") ctx.haulerClaims.add(sh.targetId);
  }
  for (const p of s.pirates) ctx.pirates.set(p.id, p);
  let maxValue = 0;
  for (const a of s.asteroids) {
    ctx.asteroids.set(a.id, a);
    if (a.value > maxValue) maxValue = a.value;
  }
  ctx.maxValue = maxValue;
  ctx.asteroidGrid.build(s.asteroids);
  ctx.veins.clear();
  for (const id of s.recon.veins) ctx.veins.add(id);
  for (const h of s.hangars)
    for (const it of h.items) if (!ctx.hangarOf.has(it.shipId)) ctx.hangarOf.set(it.shipId, h);
  for (const h of s.hangars) {
    const info = hangarInfo(ctx, h);
    for (const it of h.items) {
      const ship = ctx.ships.get(it.shipId);
      if (ship) setBoardEffects(ship, boardBoosts(s, info.occ, ship, ctx.ships));
    }
  }
  compileCards(s, ctx.cards);
  const recall = ctx.cards.recall;
  ctx.recall = !!s.warp || !!firing(s, recall, null, ctx);
  ctx.recalled.clear();
  if (!ctx.recall && recall.length > 0) {
    for (const sh of s.ships) if (firing(s, recall, sh, ctx)) ctx.recalled.add(sh.id);
  }
  return ctx;
}
function hangarInfo(c, h) {
  let info = c.hangarInfo.get(h);
  if (info) return info;
  const occ = Array.from({ length: h.slots }, () => null);
  let drones = 0;
  let allFighters = true;
  for (const it of h.items) {
    const ship = c.ships.get(it.shipId);
    if (ship?.cls !== "fighter") allFighters = false;
    if (!ship) continue;
    if (ship.cls === "drone") drones++;
    const size = SHIP_STATS[ship.cls].slots;
    for (let i = 0; i < size; i++) if (it.start + i < h.slots) occ[it.start + i] = it.shipId;
  }
  info = { occ, drones, allFighters };
  c.hangarInfo.set(h, info);
  return info;
}
function dockRepair(s, c, ship) {
  const h = c.hangarOf.get(ship.id);
  if (!h) return 0;
  const syn = repairSynergy(s, hangarInfo(c, h).occ, ship, c.ships);
  return HANGAR_TYPES[h.type].repairRate * (syn?.factor ?? 1) * (1 + SCALE_REPAIR_FIELD * lvl(s, "repair"));
}
function recalled(c, ship) {
  return c.recall || c.recalled.has(ship.id);
}
function card(s, c, action, ship) {
  const list = c.cards[action];
  return list.length > 0 ? firing(s, list, ship, c) : null;
}
function stanceCardOf(s, c, ship) {
  const list = c.cards.stance;
  if (list.length === 0) return null;
  const hit = firing(s, list, ship, c);
  if (hit) {
    if (hit.then.seconds) ship.hold = { card: hit.id, until: s.time + hit.then.seconds };
    return hit;
  }
  const h = ship.hold;
  if (!h) return null;
  if (h.until > s.time) {
    const held = list.find((x) => x.id === h.card);
    if (held) return held;
  }
  delete ship.hold;
  return null;
}
function stanceOf(s, c, ship) {
  const rc = stanceCardOf(s, c, ship);
  const key = (ship.hangarId * 8 + CLASS_INDEX[ship.cls]) * 32 + (rc ? s.cards.indexOf(rc) + 1 : 0);
  let st = c.stances.get(key);
  if (!st) {
    st = effectiveStance(s, ship, rc);
    c.stances.set(key, st);
  }
  return st;
}
function modCount(ship, id) {
  let n = 0;
  for (const m of ship.modules) if (m === id) n++;
  return n;
}
function cargoCap(s, cls2, ship) {
  const base = SHIP_STATS[cls2].cargo * (ship ? COMPRESSOR_CARGO ** modCount(ship, "compressor") * boardEffects(ship).cargo : 1);
  if (cls2 === "barge") return base * (1 + SCALE_CARGO_BARGE * lvl(s, "bargeCap"));
  if (cls2 === "drone") return base * (1 + SCALE_CARGO_DRONE * lvl(s, "droneCargo"));
  if (cls2 === "hauler") return base * (1 + SCALE_CARGO_HAULER * lvl(s, "haulerHold"));
  if (cls2 === "harvester") return base * (1 + SCALE_CARGO_HARVESTER * lvl(s, "harvestCargo"));
  return base;
}
function speed(s, ship) {
  let v = SHIP_STATS[ship.cls].speed;
  if (ship.cls === "hauler") v *= 1 + SCALE_SPEED_HAULER * lvl(s, "haulSpeed");
  else if (ship.cls === "drone") v *= 1 + SCALE_SPEED_DRONE * lvl(s, "droneSpeed");
  else if (ship.cls === "barge") v *= 1 + SCALE_SPEED_BARGE * lvl(s, "bargeThrust");
  else if (ship.cls === "scout") v *= 1 + SCALE_SPEED_SCOUT * lvl(s, "scoutSpeed");
  else if (ship.cls === "repair") v *= 1 + SCALE_SPEED_REPAIR * lvl(s, "repairSpeed");
  else if (ship.cls === "harvester") v *= 1 + SCALE_SPEED_HARVESTER * lvl(s, "harvestSpeed");
  return v * TRACTOR_SPEED ** modCount(ship, "tractor") * boardEffects(ship).speed;
}
function fighterDamage(s, c, ship) {
  let d = SHIP_STATS.fighter.damage * (1 + SCALE_COMBAT_DAMAGE * lvl(s, "damage"));
  if (lvl(s, "fighterAce") > 0) {
    const h = c.hangarOf.get(ship.id);
    if (h && hangarInfo(c, h).allFighters) d *= SCALE_COMBAT_FIGHTERACEFLAT;
  }
  return d * LASER_DAMAGE ** modCount(ship, "laser") * boardEffects(ship).damage;
}
function miningRate(s, c, ship) {
  let r = MINING_RATE * (1 + SCALE_MINING_YIELD * lvl(s, "yield")) * (1 + repeatEffect(s, "deepYield"));
  if (lvl(s, "droneSwarm") > 0) {
    const h = c.hangarOf.get(ship.id);
    const n = h ? hangarInfo(c, h).drones : 0;
    r *= 1 + Math.min(SCALE_MINING_SWARMCAP, SCALE_MINING_SWARMPERDRONE * n);
  }
  return r * LASER_RATE ** modCount(ship, "laser") * boardEffects(ship).mining;
}
function inHazard(s, p) {
  for (const h of s.hazards) if (dist2(h.pos, p) < h.radius * h.radius) return true;
  return false;
}
function covered(s, p, c) {
  if (dist(p, s.carrier.pos) < COVER_RADIUS) return true;
  for (const sh of c.byClass.barge)
    if (sh.mode === "station" && dist(p, sh.pos) < COVER_RADIUS * 0.6) return true;
  for (const sh of c.byClass.fighter)
    if (sh.mode !== "docked" && dist(p, sh.pos) < COVER_RADIUS * 0.5) return true;
  return false;
}
function nearestPirate(s, p, within) {
  let best = null;
  let bd = within * within;
  for (const pi of s.pirates) {
    const d = dist2(pi.pos, p);
    if (d < bd) {
      bd = d;
      best = pi;
    }
  }
  return best;
}
function damageShip(s, ship, dmg) {
  if (ship.cls === "hauler" && lvl(s, "haulerArmor") > 0) dmg *= SCALE_HULL_HAULERARMORFLAT;
  if (ship.cls === "barge") dmg *= 1 - SCALE_COMBAT_BARGESHELL * lvl(s, "bargeShell");
  dmg *= SHIELD_TAKEN ** modCount(ship, "shield");
  ship.hull -= dmg;
}
function damageCarrier(s, dmg) {
  const c = s.carrier;
  const hp = shieldHp(s);
  if (c.shield > 0) {
    const absorbed = Math.min(dmg, c.shield * hp);
    c.shield -= absorbed / hp;
    dmg -= absorbed;
  }
  c.hull -= dmg;
}
function destroyShip(s, ship, cause) {
  s.fx.push({ kind: "explosion", a: copy(ship.pos), b: copy(ship.pos), ttl: 0.8 });
  removeFromHangars(s, ship.id);
  s.stats.shipsLost++;
  queueRebuild(s, ship);
  emit(s, "ShipLost", { cls: ship.cls, cause });
}
function unloadAtCarrier(s, ship) {
  const c = s.carrier;
  if (ship.h2 > 0) {
    c.h2 += ship.h2;
    ship.h2 = 0;
  }
  if (ship.cargo <= 0) return true;
  const space = carrierStorage(s) - c.ore;
  const amt = Math.min(space, ship.cargo);
  if (amt <= 0) return false;
  const val = ship.cargoValue / ship.cargo * amt;
  c.ore += amt;
  c.oreValue += val;
  s.stats.oreValueDelivered += val;
  ship.cargo -= amt;
  ship.cargoValue -= val;
  if (ship.cargo < 1e-6) {
    ship.cargo = 0;
    ship.cargoValue = 0;
  }
  return ship.cargo === 0;
}
function transfer(from, to, cap) {
  if (from.cargo <= 0) return;
  const amt = Math.min(from.cargo, cap - to.cargo);
  if (amt <= 0) return;
  const val = from.cargoValue / from.cargo * amt;
  to.cargo += amt;
  to.cargoValue += val;
  from.cargo -= amt;
  from.cargoValue -= val;
  if (from.cargo < 1e-6) {
    from.cargo = 0;
    from.cargoValue = 0;
  }
}
function dock(s, ship) {
  unloadAtCarrier(s, ship);
  ship.mode = "docked";
  ship.targetId = -1;
  ship.escortId = -1;
  ship.station = null;
  ship.bargeId = -1;
}
function goHome(s, ship, dt) {
  if (moveToward(ship.pos, s.carrier.pos, speed(s, ship) * dt, DOCK_RADIUS * 0.5)) {
    dock(s, ship);
    return true;
  }
  return false;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/cards.ts
function cardActive(s, card2) {
  return card2.enabled && s.unlockedRules.includes(ACTION_DEFS[card2.then.kind].unlock);
}
var LEVELS = ["hangar", "class", "fleet"];
function compileCards(s, out) {
  for (const a in ACTION_DEFS) (out[a] ??= []).length = 0;
  for (const level of LEVELS)
    for (const card2 of s.cards)
      if (card2.scope.kind === level && cardActive(s, card2)) out[card2.then.kind].push(card2);
  return out;
}
function inScope(sc, ship) {
  if (!ship) return sc.kind === "fleet";
  return sc.kind === "fleet" || (sc.kind === "class" ? ship.cls === sc.cls : ship.hangarId === sc.id);
}
function near(list, p, r, ok = () => true) {
  for (const x of list) if (dist2(x.pos, p) < r * r && ok(x)) return true;
  return false;
}
function anyOreWithin(s, ctx2, p, r) {
  let found = false;
  const r2 = r * r;
  ctx2.asteroidGrid.rings(
    p,
    (d) => !found && d < r,
    (i) => {
      const a = s.asteroids[i];
      if (a.ore > 0 && dist2(a.pos, p) < r2) {
        found = true;
        return false;
      }
    }
  );
  return found;
}
function conditionHolds(s, c, ship, ctx2) {
  const v = c.value ?? 0;
  switch (c.kind) {
    case "always":
      return true;
    case "wave":
      return s.wave.warning || s.wave.active;
    case "storm":
      return s.storm.active > 0;
    case "energyBelow":
      return s.carrier.energy < maxEnergy(s) * v;
    case "shieldBelow":
      return s.carrier.shield < v;
    case "pirateWithin":
      return v > 0 ? near(s.pirates, (ship ?? s.carrier).pos, v) : s.pirates.length > 0;
  }
  if (!ship) return false;
  switch (c.kind) {
    case "cargoAbove":
      return (ship.cls === "harvester" ? ship.h2 : ship.cargo) / cargoCap(s, ship.cls, ship) >= v;
    case "hullBelow":
      return ship.hull < maxHull(s, ship.cls) * v;
    case "carrierFarther":
      return dist(ship.pos, s.carrier.pos) > v;
    case "asteroidFarther":
      return ctx2 ? !anyOreWithin(s, ctx2, ship.pos, v) : !near(s.asteroids, ship.pos, v, (a) => a.ore > 0);
  }
}
function firing(s, list, ship, ctx2) {
  for (const card2 of list)
    if (inScope(card2.scope, ship) && card2.when.every((c) => conditionHolds(s, c, ship, ctx2)))
      return card2;
  return null;
}
function nextCardId(s) {
  let id = 0;
  for (const c of s.cards) if (c.id > id) id = c.id;
  return id + 1;
}
function cardSlots(s) {
  return CARD_SLOTS + SCALE_CARD_SLOTS * lvl(s, "doctrineSlots") + Math.round(admiraltyEffect(s, "admDoctrine"));
}
function presetCard(id, cardId, enabled, param) {
  const def = PRESETS[id];
  const card2 = { id: cardId, enabled, preset: id, ...structuredClone(def.card) };
  if (param !== void 0 && def.param !== void 0) card2.when[def.param].value = param;
  return card2;
}
function addPreset(s, id, enabled) {
  if (s.cards.length >= cardSlots(s)) return null;
  const card2 = presetCard(id, nextCardId(s), enabled);
  s.cards.push(card2);
  return card2;
}
var clamp2 = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function checkCard(s, card2, hangarIds = stateOf(s).ops.flatMap((o) => o.hangars.map((h) => h.id))) {
  const then = card2.then;
  const action = ACTION_DEFS[then?.kind];
  if (!action) return "Pick an action";
  if (!s.unlockedRules.includes(action.unlock)) return "That action is locked";
  const sc = card2.scope;
  const fits2 = sc?.kind === "fleet" || !!action.classes && (sc?.kind === "hangar" ? hangarIds.includes(sc.id) : sc?.kind === "class" && action.classes.includes(sc.cls));
  if (!fits2) return "That action does nothing for these units";
  const when = card2.when;
  if (!Array.isArray(when) || !when.length || when.length > MAX_CONDITIONS)
    return `Use 1 to ${MAX_CONDITIONS} conditions`;
  for (const c of when) {
    const def = CONDITION_DEFS[c?.kind];
    if (!def || def.ship && !action.classes) return "The carrier cannot read that condition";
    const vd = def.value;
    if (vd) c.value = clamp2(Number.isFinite(c.value) ? c.value : vd.def, vd.min, vd.max);
    else delete c.value;
  }
  if (then.kind === "stance") {
    if (!STANCE_SWITCHES.includes(then.to)) return "Pick a stance";
    const sec = Math.round(then.seconds ?? 0);
    if (sec > 0) then.seconds = Math.min(600, sec);
    else delete then.seconds;
  } else {
    delete then.to;
    delete then.seconds;
  }
  if (typeof card2.enabled !== "boolean") card2.enabled = true;
  if (card2.preset && !Object.hasOwn(PRESETS, card2.preset)) delete card2.preset;
  return null;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/viewAccessors.ts
var SimView = class {
  constructor(g, op) {
    this.g = g;
    this.op = op;
  }
  g;
  op;
  get version() {
    return this.g.version;
  }
  set version(v) {
    this.g.version = v;
  }
  get seed() {
    return this.g.seed;
  }
  set seed(v) {
    this.g.seed = v;
  }
  get time() {
    return this.g.time;
  }
  set time(v) {
    this.g.time = v;
  }
  get nextId() {
    return this.g.nextId;
  }
  set nextId(v) {
    this.g.nextId = v;
  }
  get credits() {
    return this.g.credits;
  }
  set credits(v) {
    this.g.credits = v;
  }
  get research() {
    return this.g.research;
  }
  set research(v) {
    this.g.research = v;
  }
  get marks() {
    return this.g.marks;
  }
  set marks(v) {
    this.g.marks = v;
  }
  get modifiers() {
    return this.g.modifiers;
  }
  set modifiers(v) {
    this.g.modifiers = v;
  }
  get challenge() {
    return this.g.challenge;
  }
  set challenge(v) {
    this.g.challenge = v;
  }
  get challengesDone() {
    return this.g.challengesDone;
  }
  set challengesDone(v) {
    this.g.challengesDone = v;
  }
  get admiralty() {
    return this.g.admiralty;
  }
  set admiralty(v) {
    this.g.admiralty = v;
  }
  get loadouts() {
    return this.g.loadouts;
  }
  set loadouts(v) {
    this.g.loadouts = v;
  }
  get researchLevels() {
    return this.g.researchLevels;
  }
  set researchLevels(v) {
    this.g.researchLevels = v;
  }
  get unlocked() {
    return this.g.unlocked;
  }
  set unlocked(v) {
    this.g.unlocked = v;
  }
  get hulls() {
    return this.g.hulls;
  }
  set hulls(v) {
    this.g.hulls = v;
  }
  get unlockedRules() {
    return this.g.unlockedRules;
  }
  set unlockedRules(v) {
    this.g.unlockedRules = v;
  }
  get systems() {
    return this.g.systems;
  }
  set systems(v) {
    this.g.systems = v;
  }
  get fields() {
    return this.g.fields;
  }
  set fields(v) {
    this.g.fields = v;
  }
  get alerts() {
    return this.g.alerts;
  }
  set alerts(v) {
    this.g.alerts = v;
  }
  get doctrine() {
    return this.g.doctrine;
  }
  set doctrine(v) {
    this.g.doctrine = v;
  }
  get cards() {
    return this.g.cards;
  }
  set cards(v) {
    this.g.cards = v;
  }
  get automation() {
    return this.g.automation;
  }
  set automation(v) {
    this.g.automation = v;
  }
  get stats() {
    return this.g.stats;
  }
  set stats(v) {
    this.g.stats = v;
  }
  get lifetime() {
    return this.g.lifetime;
  }
  set lifetime(v) {
    this.g.lifetime = v;
  }
  get powerMode() {
    return this.g.powerMode;
  }
  set powerMode(v) {
    this.g.powerMode = v;
  }
  get log() {
    return this.g.log;
  }
  set log(v) {
    this.g.log = v;
  }
  get events() {
    return this.g.events;
  }
  set events(v) {
    this.g.events = v;
  }
  get routes() {
    return this.g.routes;
  }
  set routes(v) {
    this.g.routes = v;
  }
  get savedAt() {
    return this.g.savedAt;
  }
  set savedAt(v) {
    this.g.savedAt = v;
  }
  get id() {
    return this.op.id;
  }
  set id(v) {
    this.op.id = v;
  }
  get rng() {
    return this.op.rng;
  }
  set rng(v) {
    this.op.rng = v;
  }
  get carrier() {
    return this.op.carrier;
  }
  set carrier(v) {
    this.op.carrier = v;
  }
  get hangars() {
    return this.op.hangars;
  }
  set hangars(v) {
    this.op.hangars = v;
  }
  get ships() {
    return this.op.ships;
  }
  set ships(v) {
    this.op.ships = v;
  }
  get pirates() {
    return this.op.pirates;
  }
  set pirates(v) {
    this.op.pirates = v;
  }
  get asteroids() {
    return this.op.asteroids;
  }
  set asteroids(v) {
    this.op.asteroids = v;
  }
  get containers() {
    return this.op.containers;
  }
  set containers(v) {
    this.op.containers = v;
  }
  get hazards() {
    return this.op.hazards;
  }
  set hazards(v) {
    this.op.hazards = v;
  }
  get recon() {
    return this.op.recon;
  }
  set recon(v) {
    this.op.recon = v;
  }
  get systemId() {
    return this.op.systemId;
  }
  set systemId(v) {
    this.op.systemId = v;
  }
  get warp() {
    return this.op.warp;
  }
  set warp(v) {
    this.op.warp = v;
  }
  get wave() {
    return this.op.wave;
  }
  set wave(v) {
    this.op.wave = v;
  }
  get storm() {
    return this.op.storm;
  }
  set storm(v) {
    this.op.storm = v;
  }
  get reserveTimers() {
    return this.op.reserveTimers;
  }
  set reserveTimers(v) {
    this.op.reserveTimers = v;
  }
  get incomeAvg() {
    return this.op.incomeAvg;
  }
  set incomeAvg(v) {
    this.op.incomeAvg = v;
  }
  get miningIncomeAvg() {
    return this.op.miningIncomeAvg;
  }
  set miningIncomeAvg(v) {
    this.op.miningIncomeAvg = v;
  }
  get fx() {
    return this.op.fx;
  }
  set fx(v) {
    this.op.fx = v;
  }
  get noCoverAt() {
    return this.op.noCoverAt;
  }
  set noCoverAt(v) {
    this.op.noCoverAt = v;
  }
  get rebuildQueue() {
    return this.op.rebuildQueue;
  }
  set rebuildQueue(v) {
    this.op.rebuildQueue = v;
  }
  get automationTimer() {
    return this.op.automationTimer;
  }
  set automationTimer(v) {
    this.op.automationTimer = v;
  }
};

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/view.ts
var views = /* @__PURE__ */ new WeakMap();
function bind(g, op) {
  let v = views.get(op);
  if (!v || v.g !== g) {
    v = new SimView(g, op);
    views.set(op, v);
  }
  return v;
}
function stateOf(s) {
  return s.g;
}
function focusOp(g) {
  if (g.focusId !== void 0) {
    for (const op of g.ops) if (op.id === g.focusId) return op;
  }
  return g.ops[0];
}
function focused(g) {
  return bind(g, focusOp(g));
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/worldgen.ts
var NAMES = [
  "Kestrel",
  "Lumen",
  "Harrow",
  "Vesper",
  "Cinder",
  "Tamsin",
  "Orrery",
  "Ashfall",
  "Nadir",
  "Umbra"
];
function makeSystems(seed) {
  const r = seeded(seed ^ 5370206);
  const layout = [
    { tier: 1, distance: 0 },
    { tier: 1, distance: 1 },
    { tier: 2, distance: 2 },
    { tier: 2, distance: 3, gas: true },
    { tier: 2, distance: 3 },
    { tier: 2, distance: 4 },
    { tier: 3, distance: 5 },
    { tier: 3, distance: 6, gas: true },
    { tier: 3, distance: 6 },
    { tier: 3, distance: 7 }
  ];
  return layout.map((l, i) => ({
    id: i,
    name: `${NAMES[i]} ${["I", "II", "III", "IV"][Math.floor(r() * 4)]}`,
    tier: l.tier,
    distance: l.distance,
    oreMult: 1 + l.distance * 0.12,
    brightness: Math.round((0.6 + r() * 0.9) * 100) / 100,
    gasGiant: !!l.gas,
    discovered: l.distance <= 1,
    seed: Math.floor(r() * 1e9)
  }));
}
function h2Storm(s) {
  return s.storm.active > 0 && s.systems[s.systemId].gasGiant;
}
function gasGiantPos(sys) {
  const r = seeded(sys.seed ^ 2469);
  const a = r() * Math.PI * 2;
  return { x: Math.cos(a) * 120, y: -10, z: Math.sin(a) * 120 };
}
function pickOre(r, tier) {
  const table = ORE_BY_TIER[tier];
  const total = table.reduce((a, o) => a + o.weight, 0);
  let x = r() * total;
  for (const o of table) {
    x -= o.weight;
    if (x <= 0) return o;
  }
  return table[0];
}
function spawnAsteroid(s, r, center, sys, richBonus = 0) {
  const off = onSphere(r, 9, 0.6);
  const pos = { x: center.x + off.x, y: center.y + off.y, z: center.z + off.z };
  const far = Math.sqrt(center.x * center.x + center.z * center.z);
  const ore = pickOre(r, sys.tier);
  const maxOre = Math.round(80 + r() * 220);
  const rareRoll = r();
  const rare = rareRoll < SCALE_WORLD_RARECHANCE * lvl(s, "rare") ? SCALE_WORLD_RAREVALUEFLAT : 1;
  return {
    id: s.nextId++,
    pos,
    ore: maxOre,
    maxOre,
    value: ore.value * sys.oreMult * (1 + far / ORE_VALUE_DISTANCE_SCALE) * (1 + SCALE_WORLD_RICHVALUE * lvl(s, "rich")) * (1 + richBonus) * (1 + challengeBonus(s)) * (1 + admiraltyEffect(s, "admYield")) * rare,
    radius: 0.8 + maxOre / 300 * 1.6,
    respawn: 0
  };
}
function clusterCenters(sys) {
  const r = seeded(sys.seed);
  const out = [];
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2 + r() * 0.6;
    const d = 22 + i * 10 + r() * 8;
    out.push({ x: Math.cos(a) * d, y: (r() - 0.5) * 10, z: Math.sin(a) * d });
  }
  return out;
}
var FIELD_REFILL_SECS = 300;
function recordField(s) {
  const rocks = [];
  for (let i = 0; i < s.asteroids.length; i++) {
    const a = s.asteroids[i];
    const frac2 = Math.round(a.ore / a.maxOre * 1e3) / 1e3;
    if (frac2 >= 1) continue;
    rocks.push([i, frac2, frac2 > 0 ? 0 : Math.round(a.respawn * 10) / 10]);
  }
  return { left: s.time, rocks };
}
function applyField(s, rec, rocks = s.asteroids) {
  const away = Math.max(0, s.time - rec.left);
  for (const [i, frac2, respawn] of rec.rocks) {
    const a = rocks[i];
    if (!a) continue;
    if (frac2 > 0) {
      a.ore = a.maxOre * Math.min(1, frac2 + away / FIELD_REFILL_SECS);
    } else if (respawn > away) {
      a.ore = 0;
      a.respawn = respawn - away;
    }
  }
}
function sharesField(s) {
  for (const op of stateOf(s).ops) if (op.id !== s.id && op.asteroids === s.asteroids) return true;
  return false;
}
function leaveField(s) {
  if (s.asteroids.length === 0) return;
  if (!sharesField(s)) stateOf(s).fields[s.systemId] = recordField(s);
  s.asteroids = [];
}
function seedField(s, sys, r) {
  const fresh = [];
  const own = s.asteroids;
  s.asteroids = fresh;
  for (const c of clusterCenters(sys)) {
    const n = 8 + Math.floor(r() * 6);
    for (let i = 0; i < n; i++) fresh.push(spawnAsteroid(s, r, c, sys));
  }
  s.asteroids = own;
  return fresh;
}
function holdField(s, fresh) {
  const g = stateOf(s);
  const id = s.systemId;
  const held = g.ops.find((op) => op.id !== s.id && op.systemId === id && op.asteroids.length > 0);
  if (held) {
    s.asteroids = held.asteroids;
    return;
  }
  const rec = g.fields[id];
  if (rec) {
    applyField(s, rec, fresh);
    delete g.fields[id];
  }
  s.asteroids = fresh;
}
function enterSystem(s, id) {
  const keep = s.systemId === id && s.asteroids.length > 0;
  if (!keep) leaveField(s);
  const sys = s.systems[id];
  s.systemId = id;
  s.pirates = [];
  s.containers = [];
  s.fx = [];
  s.noCoverAt = void 0;
  for (const sh of s.ships) delete sh.idleUntil;
  s.carrier.pos = v3();
  s.carrier.target = null;
  const r = seeded(sys.seed);
  const fresh = seedField(s, sys, r);
  if (!keep) holdField(s, fresh);
  s.hazards = [];
  s.recon = { clusters: [], veins: [], hazards: [] };
  const hz = sys.tier === 1 ? 0 : sys.tier === 2 ? 2 : 3;
  for (let i = 0; i < hz; i++) {
    const p = onSphere(r, 90, 0.2);
    const h = {
      pos: p,
      radius: 10 + r() * 10,
      dps: sys.tier === 2 ? 2 : 6,
      kind: sys.tier === 2 ? "debris" : "radiation"
    };
    if (Math.hypot(p.x, p.z) > 25) s.hazards.push(h);
  }
  s.wave = {
    timer: sys.tier === 1 ? Infinity : 60,
    warning: false,
    active: false,
    size: 0
  };
  s.storm = {
    timer: sys.tier >= 2 || sys.gasGiant ? 90 + r() * 60 : Infinity,
    active: 0
  };
  for (const o of s.systems) if (o.distance <= sys.distance + 1) o.discovered = true;
  if (sys.tier > s.stats.furthestTier) s.stats.furthestTier = sys.tier;
  for (let t = 1; t <= sys.tier; t++) {
    for (const c of ZONE_UNLOCKS[t]) if (!s.unlocked.includes(c)) s.unlocked.push(c);
    for (const rid of ZONE_RULE_UNLOCKS[t]) unlockRule(s, rid);
  }
  unlockHulls(s);
}
function unlockRule(s, id) {
  if (s.unlockedRules.includes(id)) return;
  s.unlockedRules.push(id);
  addPreset(s, id, STARTER_RULES.includes(id));
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/state.ts
var SAVE_VERSION = 21;
function buildOp(id, seed, hullClass, levels, admiralty2 = {}) {
  const slotsBonus = (levels.slots ?? 0) + Math.floor(admiraltyEffect({ admiralty: admiralty2 }, "admLogistics") * 5);
  const hd = HULLS[hullClass];
  return {
    id,
    rng: seed,
    carrier: {
      pos: v3(),
      target: null,
      heading: 0,
      hull: hd.hull * (1 + SCALE_HULL_FRAME * (levels.frame ?? 0)),
      maxHull: hd.hull * (1 + SCALE_HULL_FRAME * (levels.frame ?? 0)),
      energy: ENERGY_MAX * 0.6,
      shield: 1,
      ore: 0,
      oreValue: 0,
      h2: 0,
      stance: "followRich",
      refinery: 0,
      hullClass
    },
    hangars: hd.start.map((type, i) => ({
      id: i + 1,
      type,
      slots: hd.slots + slotsBonus,
      items: [],
      stance: {},
      launchOrder: type === "launch" ? ["fighter", "scout", "drone", "repair", "hauler", "barge", "harvester"] : [
        "fighter",
        "drone",
        "hauler",
        "barge",
        "repair",
        "scout",
        "harvester"
      ],
      launchTimer: 0,
      target: {}
    })),
    ships: [],
    pirates: [],
    asteroids: [],
    hazards: [],
    recon: { clusters: [], veins: [], hazards: [] },
    systemId: 0,
    containers: [],
    warp: null,
    wave: { timer: Infinity, warning: false, active: false, size: 0 },
    storm: { timer: Infinity, active: 0 },
    reserveTimers: {},
    incomeAvg: 0,
    miningIncomeAvg: 0,
    fx: [],
    rebuildQueue: [],
    automationTimer: 0
  };
}
function applyForwardCharter(s) {
  if (admiraltyEffect(s, "admCharter") < 1) return;
  for (const sys of s.systems) if (sys.tier <= 2) sys.discovered = true;
  if (s.stats.furthestTier < 2) s.stats.furthestTier = 2;
  for (let t = 1; t <= 2; t++) {
    for (const cls2 of ZONE_UNLOCKS[t]) if (!s.unlocked.includes(cls2)) s.unlocked.push(cls2);
    for (const rid of ZONE_RULE_UNLOCKS[t]) unlockRule(s, rid);
  }
  unlockHulls(s);
}
function addCarrier(g) {
  const id = g.nextId++;
  const op = buildOp(id, g.seed + id * 7919, "standard", g.researchLevels, g.admiralty);
  const top = Math.max(...g.ops.flatMap((o) => o.hangars.map((h) => h.id)));
  for (const h of op.hangars) h.id += top;
  g.ops.push(op);
  const s = bind(g, op);
  s.carrier.energy = maxEnergy(s) * 0.6;
  enterSystem(s, 0);
  for (let i = 0; i < 4; i++) createShip(s, "drone", op.hangars[0].id);
  emit(s, "CarrierOnline", { system: s.systems[0].name });
  return op;
}
function newGame(seed = 1337, carry) {
  const hulls = carry?.hulls ?? ["standard"];
  const hullClass = carry?.hullClass && hulls.includes(carry.hullClass) ? carry.hullClass : "standard";
  const op = buildOp(0, seed, hullClass, carry?.researchLevels ?? {}, carry?.admiralty ?? {});
  const g = {
    version: SAVE_VERSION,
    seed,
    time: 0,
    nextId: 1,
    credits: 150 + SCALE_WORLD_STARTCREDITS * (carry?.researchLevels.startCredits ?? 0) + Math.round(softcap(carry?.admiralty?.admCredits ?? 0, 5e3)),
    research: carry?.research ?? 0,
    researchLevels: carry?.researchLevels ?? {},
    unlocked: carry?.unlocked ?? [],
    unlockedRules: [],
    hulls: [...hulls],
    systems: makeSystems(seed),
    fields: {},
    doctrine: carry?.doctrine ?? {
      fleet: { ...DEFAULT_STANCE },
      byClass: { drone: { mining: "safe" } }
    },
    alerts: carry?.alerts ?? { fleet: {}, byCarrier: {} },
    cards: carry?.cards ?? [],
    automation: {
      autoBuy: carry?.automation?.autoBuy ?? false,
      autoRebuild: carry?.automation?.autoRebuild ?? false,
      creditFloor: carry?.automation?.creditFloor ?? 0
    },
    stats: {
      oreValueDelivered: 0,
      creditsEarned: 0,
      shipsLost: 0,
      piratesKilled: 0,
      furthestTier: 1
    },
    lifetime: carry?.lifetime ?? {
      prestiges: 0,
      researchEarned: 0,
      admiralties: 0,
      marksEarned: 0
    },
    marks: carry?.marks ?? 0,
    modifiers: [...carry?.modifiers ?? []],
    challenge: carry?.challenge ?? null,
    challengesDone: [...carry?.challengesDone ?? []],
    admiralty: carry?.admiralty ?? {},
    loadouts: structuredClone(carry?.loadouts ?? {}),
    powerMode: "balanced",
    log: [],
    events: [],
    savedAt: Date.now(),
    routes: [],
    ops: [op]
  };
  const s = bind(g, op);
  s.unlockedRules = [...carry?.unlockedRules ?? []];
  if (carry) {
    for (const id of carry.discovered) if (s.systems[id]) s.systems[id].discovered = true;
  }
  s.carrier.energy = maxEnergy(s) * 0.6;
  enterSystem(s, 0);
  const start = startSystem(s);
  if (start !== 0) enterSystem(s, start);
  applyForwardCharter(s);
  for (let i = 0; i < 4; i++) createShip(s, "drone", 1);
  emit(s, "CarrierOnline", { system: s.systems[s.systemId].name });
  return g;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/combat.ts
var surveyRadius = (s) => SURVEY_RADIUS * (1 + SCALE_DEEP_SCAN * lvl(s, "deepScan"));
var veinScanRadius = (s) => VEIN_SCAN_RADIUS * (1 + SCALE_DEEP_SCAN * lvl(s, "deepScan"));
function cargoHeat(s) {
  let v = s.carrier.oreValue;
  for (const sh of s.ships) if (sh.mode !== "docked") v += sh.cargoValue;
  return v;
}
function heatFactor(s) {
  const tier = s.systems[s.systemId].tier;
  return 1 + Math.min(HEAT_FACTOR_CAP, cargoHeat(s) / (HEAT_CARGO_PER_TIER * tier));
}
function inFiringArc(heading, mount, from, to) {
  if (mount.arc >= Math.PI) return true;
  const bearing = Math.atan2(to.x - from.x, to.z - from.z);
  return Math.abs(shortestArc(heading + mount.bearing, bearing)) <= mount.arc;
}
var HIT_CHANCE_MIN = 0.15;
function hitChance(tracking, evasion) {
  return clamp(0.5 + tracking - evasion, HIT_CHANCE_MIN, 1);
}
function waveSize(s) {
  const sys = s.systems[s.systemId];
  const base = WAVE_SIZE_BASE + sys.distance * WAVE_SIZE_PER_DISTANCE + (sys.tier - 2) * WAVE_SIZE_PER_TIER;
  return Math.max(1, Math.round(base * heatFactor(s)));
}
function waveWarning(s) {
  let scouts = 0;
  for (const x of s.ships) if (x.cls === "scout" && x.mode !== "docked") scouts++;
  return WAVE_WARNING + SCALE_COMBAT_WARNINGPERSENSORS * lvl(s, "sensors") + (lvl(s, "scoutRelay") > 0 ? SCALE_COMBAT_WARNINGPERRELAY * scouts : 0);
}
function fighterTarget(s, ship, ctx2, engagement) {
  const sensor = SHIP_STATS.fighter.sensor;
  if (engagement === "passive") return null;
  if (engagement === "aggressive")
    return nearestPirate(s, ship.pos, sensor) ?? nearestPirate(s, s.carrier.pos, sensor * AGGRESSIVE_CARRIER_SENSOR_MULT);
  if (engagement === "escort") {
    const ward = ctx2.ships.get(ship.escortId);
    const anchor = ward ? ward.pos : s.carrier.pos;
    let best2 = null;
    let bd2 = Infinity;
    for (const p of s.pirates) {
      const d = dist(p.pos, anchor);
      if (p.targetId === ship.escortId && d < ESCORT_ATTACKER_RANGE || d < ESCORT_NEAR) {
        if (d < bd2) {
          bd2 = d;
          best2 = p;
        }
      }
    }
    return best2;
  }
  let best = null;
  let bd = Infinity;
  for (const p of s.pirates) {
    const victim = p.targetId === CARRIER ? s.carrier.pos : ctx2.ships.get(p.targetId)?.pos;
    const engaged = victim && dist(p.pos, victim) < DEFENSIVE_VICTIM_RANGE;
    const nearCarrier = dist(p.pos, s.carrier.pos) < CARRIER_SENSOR;
    if (!engaged && !nearCarrier) continue;
    const d = dist(p.pos, ship.pos);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
function pickWard(ctx2) {
  let best = -1;
  let bs = -Infinity;
  for (const w of ctx2.wards) {
    if (w.mode === "docked") continue;
    const n = ctx2.escorts.get(w.id) ?? 0;
    const score = (w.cls === "barge" ? 3 : 1) + w.cargo / 200 - n * 2.5;
    if (score > bs) {
      bs = score;
      best = w.id;
    }
  }
  return best;
}
function orbit(p, c, r, t, phase, step) {
  const a = t * 0.35 + phase;
  moveToward(
    p,
    {
      x: c.x + Math.cos(a) * r,
      y: c.y + Math.sin(a * 0.7) * 2,
      z: c.z + Math.sin(a) * r
    },
    step
  );
}
function fighter(s, ship, dt, ctx2, engagement) {
  const v = speed(s, ship) * dt;
  if (engagement === "escort") {
    const ward2 = ctx2.ships.get(ship.escortId);
    if (!ward2 || ward2.mode === "docked") {
      const prev = ship.escortId;
      if (prev >= 0) ctx2.escorts.set(prev, Math.max(0, (ctx2.escorts.get(prev) ?? 1) - 1));
      ship.escortId = pickWard(ctx2);
      if (ship.escortId >= 0)
        ctx2.escorts.set(ship.escortId, (ctx2.escorts.get(ship.escortId) ?? 0) + 1);
    }
  } else ship.escortId = -1;
  const target = fighterTarget(s, ship, ctx2, engagement);
  ship.fireCooldown -= dt;
  if (target) {
    ship.mode = "attack";
    ship.targetId = target.id;
    const range = SHIP_STATS.fighter.range * (1 + SCALE_COMBAT_FIGHTERRANGE * lvl(s, "fighterRange"));
    moveToward(ship.pos, target.pos, v, range * 0.7);
    if (dist(ship.pos, target.pos) <= range) {
      const hc = hitChance(FIGHTER_TRACKING, PIRATE_TYPES[target.kind].evasion);
      target.hull -= fighterDamage(s, ctx2, ship) * hc * dt;
      if (ship.fireCooldown <= 0) {
        s.fx.push({
          kind: "laser",
          a: copy(ship.pos),
          b: copy(target.pos),
          ttl: 0.15
        });
        ship.fireCooldown = 0.35;
      }
    }
    return;
  }
  ship.targetId = -1;
  const ward = ctx2.ships.get(ship.escortId);
  if (engagement === "escort" && ward) {
    ship.mode = "escort";
    orbit(ship.pos, ward.pos, ESCORT_ORBIT_RADIUS, s.time, ship.id, v);
  } else if (engagement === "aggressive") {
    ship.mode = "patrol";
    orbit(ship.pos, s.carrier.pos, AGGRESSIVE_ORBIT_RADIUS, s.time * 0.5, ship.id, v);
  } else {
    ship.mode = "patrol";
    orbit(ship.pos, s.carrier.pos, PATROL_ORBIT_RADIUS, s.time, ship.id, v);
  }
}
function scout(s, ship, dt, ctx2) {
  const r = s.recon;
  const sensor2 = SHIP_STATS.scout.sensor * SHIP_STATS.scout.sensor;
  for (let i = 0; i < s.hazards.length; i++) {
    if (r.hazards.includes(i)) continue;
    const h = s.hazards[i];
    if (dist2(h.pos, ship.pos) < sensor2) {
      r.hazards.push(i);
      emit(s, "HazardCharted", { hazard: h.kind });
    }
  }
  const centers = clusterCenters(s.systems[s.systemId]);
  let target = -1;
  let bd = Infinity;
  for (let i = 0; i < centers.length; i++) {
    if (r.clusters.includes(i)) continue;
    if (ctx2.byClass.scout.some((o) => o !== ship && o.targetId === i && o.mode === "toAsteroid"))
      continue;
    const d = dist2(ship.pos, centers[i]);
    if (d < bd) {
      bd = d;
      target = i;
    }
  }
  const v = speed(s, ship) * dt;
  if (target < 0) {
    ship.mode = "patrol";
    ship.targetId = -1;
    orbit(ship.pos, s.carrier.pos, SCOUT_ORBIT_RADIUS, s.time * 0.15, ship.id * 1.7, v);
    if (r.clusters.length >= centers.length && Math.floor(s.time * 10) % 600 === ship.id % 600)
      r.clusters.length = 0;
    return;
  }
  ship.mode = "toAsteroid";
  ship.targetId = target;
  if (moveToward(ship.pos, centers[target], v, surveyRadius(s))) surveyCluster(s, target, ctx2);
}
function surveyCluster(s, i, ctx2) {
  const r = s.recon;
  if (!r.clusters.includes(i)) r.clusters.push(i);
  const c = clusterCenters(s.systems[s.systemId])[i];
  r.veins = r.veins.filter((id) => ctx2.asteroids.has(id));
  const rich = ctx2.maxValue * VEIN_VALUE_SHARE;
  const scanR = veinScanRadius(s);
  const r2 = scanR * scanR;
  let found = 0;
  for (const a of s.asteroids) {
    if (a.ore <= 0 || a.value < rich || dist2(a.pos, c) > r2 || r.veins.includes(a.id)) continue;
    r.veins.push(a.id);
    ctx2.veins.add(a.id);
    found++;
  }
  if (found > 0) emit(s, "VeinFound", { veins: found });
}
function damagedShips(s, ctx2) {
  if (!ctx2.damagedBuilt) {
    ctx2.damagedBuilt = true;
    for (const o of s.ships) if (o.hull < maxHull(s, o.cls)) ctx2.damaged.push(o);
  }
  return ctx2.damaged;
}
function repairDrone(s, ship, dt, ctx2) {
  const v = speed(s, ship) * dt;
  const damaged = damagedShips(s, ctx2);
  let patient = ctx2.ships.get(ship.targetId);
  if (!patient || isStowed(patient) || patient.hull >= maxHull(s, patient.cls) * 0.98) {
    patient = void 0;
    let worst = 0.85;
    for (const o of damaged) {
      if (o.id === ship.id || isStowed(o)) continue;
      let frac2 = o.hull / maxHull(s, o.cls);
      if (o.cls === "barge" || o.cls === "fighter") frac2 -= 0.1;
      if (frac2 < worst) {
        worst = frac2;
        patient = o;
      }
    }
    ship.targetId = patient ? patient.id : -1;
  }
  if (!patient) {
    goHome(s, ship, dt);
    return;
  }
  ship.mode = "repairing";
  const range = SHIP_STATS.repair.range;
  moveToward(ship.pos, patient.pos, v, range * 0.6);
  const heal = 7 * (1 + SCALE_REPAIR_FIELD * lvl(s, "repair")) * (1 + SCALE_REPAIR_BEAM * lvl(s, "repairBeam")) * dt;
  const nano = lvl(s, "repairNano") > 0;
  if (nano) {
    for (const o of damaged) {
      if (isStowed(o) || dist(o.pos, ship.pos) > range) continue;
      o.hull = Math.min(maxHull(s, o.cls), o.hull + heal);
    }
  } else if (dist(patient.pos, ship.pos) <= range) {
    patient.hull = Math.min(maxHull(s, patient.cls), patient.hull + heal);
  }
  ship.fireCooldown -= dt;
  if (ship.fireCooldown <= 0 && dist(patient.pos, ship.pos) <= range) {
    s.fx.push({
      kind: "repair",
      a: copy(ship.pos),
      b: copy(patient.pos),
      ttl: 0.3
    });
    ship.fireCooldown = 0.5;
  }
}
function waveKind(s) {
  const sys = s.systems[s.systemId];
  const bomber = sys.tier >= 3 ? WAVE_BOMBER_CHANCE_DEEP : sys.distance >= WAVE_BOMBER_DISTANCE ? WAVE_BOMBER_CHANCE_FAR : 0;
  const r = rand(s);
  if (r < bomber) return "bomber";
  if (r < bomber + WAVE_INTERCEPTOR_CHANCE) return "interceptor";
  return "gunship";
}
function spawnWave(s, count) {
  const sys = s.systems[s.systemId];
  const r = seeded(s.rng ^ 119);
  const a = r() * Math.PI * 2;
  const hullScale = 1 + sys.distance * PIRATE_HULL_PER_DISTANCE;
  const damageScale = 1 + sys.distance * PIRATE_DAMAGE_PER_DISTANCE;
  for (let i = 0; i < count; i++) {
    const kind = waveKind(s);
    const def = PIRATE_TYPES[kind];
    const hull = PIRATE_BASE.hull * def.hull * hullScale;
    s.pirates.push({
      id: s.nextId++,
      kind,
      pos: {
        x: s.carrier.pos.x + Math.cos(a) * PIRATE_SPAWN_RADIUS + randRange(s, -PIRATE_SPAWN_JITTER, PIRATE_SPAWN_JITTER),
        y: randRange(s, -PIRATE_SPAWN_HEIGHT, PIRATE_SPAWN_HEIGHT),
        z: s.carrier.pos.z + Math.sin(a) * PIRATE_SPAWN_RADIUS + randRange(s, -PIRATE_SPAWN_JITTER, PIRATE_SPAWN_JITTER)
      },
      hull,
      maxHull: hull,
      damage: PIRATE_BASE.damage * def.damage * damageScale,
      speed: PIRATE_BASE.speed * def.speed,
      targetId: -1,
      fireCooldown: 0
    });
  }
}
function threats(s, dt) {
  const sys = s.systems[s.systemId];
  if (sys.tier === 1) return;
  const w = s.wave;
  w.timer -= dt;
  const warn = waveWarning(s);
  if (!w.warning && w.timer <= warn) {
    w.warning = true;
    w.size = waveSize(s);
    emit(s, "PirateWaveIncoming", { size: w.size, eta: Math.ceil(w.timer) });
  }
  if (w.timer <= 0) {
    w.warning = false;
    w.active = true;
    spawnWave(s, w.size);
    emit(s, "PiratesArrived", { size: w.size });
    w.timer = WAVE_INTERVAL(sys.tier) * randRange(s, ...WAVE_INTERVAL_JITTER);
  }
  const st = s.storm;
  if (st.active > 0) {
    st.active -= dt;
    if (st.active <= 0) emit(s, "StormPassed", { h2: s.systems[s.systemId].gasGiant });
  } else {
    st.timer -= dt;
    if (st.timer <= 0) {
      st.active = STORM_DURATION;
      st.timer = randRange(s, ...STORM_GAP);
      emit(s, "StormStarted", { h2: s.systems[s.systemId].gasGiant });
    }
  }
}
function gasGiantTargetBias(s, sh) {
  if (sh.cls !== "harvester" || !s.systems[s.systemId].gasGiant) return 1;
  return GAS_PIRATE_HARVESTER_BIAS;
}
function kindTargetBias(kind, sh) {
  if (kind === "interceptor") {
    if (sh.cls === "drone" || sh.cls === "harvester" || sh.cls === "fighter") return 2.5;
    if (sh.cls === "barge" || sh.cls === "hauler") return 0.5;
    return 1;
  }
  if (kind === "bomber") {
    if (sh.cls === "barge") return 1.8;
    if (sh.cls === "hauler" || sh.cls === "harvester") return 1.2;
    if (sh.cls === "fighter" || sh.cls === "drone" || sh.cls === "scout" || sh.cls === "repair")
      return 0.6;
    return 1;
  }
  return 1;
}
function pirateTargetScore(s, sh, kind = "gunship") {
  if (isStowed(sh)) return 0;
  return baseTargetScore(s, sh) * kindTargetBias(kind, sh) * gasGiantTargetBias(s, sh);
}
function baseTargetScore(s, sh) {
  if (sh.cls === "barge") return 4 + sh.cargo / cargoCap(s, "barge", sh) * 6;
  if (sh.cls === "hauler" || sh.cls === "harvester") return 2 + sh.cargo / 60;
  if (sh.cls === "fighter") return 1.5;
  return 1;
}
function pirateStep(s, dt, ctx2) {
  for (const p of s.pirates) {
    const def = PIRATE_TYPES[p.kind];
    let tgtPos = p.targetId === CARRIER ? s.carrier.pos : ctx2.ships.get(p.targetId)?.pos ?? null;
    const t = ctx2.ships.get(p.targetId);
    if (!tgtPos || t && isStowed(t) || rand(s) < dt / 3) {
      let best = CARRIER;
      let bs = 0.6 * def.carrierBias / (dist(p.pos, s.carrier.pos) + 30);
      for (const sh of ctx2.ships.values()) {
        const sc = pirateTargetScore(s, sh, p.kind);
        if (sc <= 0) continue;
        const v = sc / (dist(p.pos, sh.pos) + 30);
        if (v > bs) {
          bs = v;
          best = sh.id;
        }
      }
      p.targetId = best;
      tgtPos = best === CARRIER ? s.carrier.pos : ctx2.ships.get(best).pos;
    }
    const range = p.targetId === CARRIER ? 12 : 7;
    moveToward(p.pos, tgtPos, p.speed * dt, range * 0.8);
    p.fireCooldown -= dt;
    if (dist(p.pos, tgtPos) <= range) {
      const victim = p.targetId === CARRIER ? null : ctx2.ships.get(p.targetId) ?? null;
      const evasion = victim ? SHIP_STATS[victim.cls].evasion : 0;
      const dmg = p.damage * hitChance(def.tracking, evasion) * dt;
      if (p.targetId === CARRIER) damageCarrier(s, dmg);
      else if (victim) damageShip(s, victim, dmg);
      if (p.fireCooldown <= 0) {
        s.fx.push({
          kind: "pirateLaser",
          a: copy(p.pos),
          b: copy(tgtPos),
          ttl: 0.15
        });
        p.fireCooldown = 0.5;
      }
    }
  }
}
function carrierTurrets(s, dt) {
  if (s.pirates.length === 0) return;
  const c = s.carrier.pos;
  const dmgMul = 1 + TURRET_DAMAGE_PER_LEVEL * lvl(s, "turretDamage");
  const rangeMul = 1 + TURRET_RANGE_PER_LEVEL * lvl(s, "turretRange");
  for (const mount of HULLS[s.carrier.hullClass].turrets) {
    const t = TURRETS[mount.kind];
    const r2 = (t.range * rangeMul) ** 2;
    let target = null;
    let best = Infinity;
    for (const p of s.pirates) {
      if (p.hull <= 0) continue;
      const d2 = dist2(p.pos, c);
      if (d2 > r2 || !inFiringArc(s.carrier.heading, mount, c, p.pos)) continue;
      const score = mount.kind === "pd" ? d2 : -p.hull;
      if (score < best) {
        best = score;
        target = p;
      }
    }
    if (!target) continue;
    const hc = hitChance(t.tracking, PIRATE_TYPES[target.kind].evasion);
    target.hull -= t.damage * dmgMul * hc * dt;
    if (Math.floor(s.time / t.period) !== Math.floor((s.time - dt) / t.period))
      s.fx.push({
        kind: "turretLaser",
        a: copy(c),
        b: copy(target.pos),
        ttl: 0.15
      });
  }
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/mining.ts
var BARGE_BAY_SLOTS = 1;
var CONTAINER_SHARE = 0.5;
var CONTAINER_TTL = 90;
function bargeBaySlots(s) {
  return BARGE_BAY_SLOTS * lvl(s, "bargeBay");
}
function bayFree(s, b) {
  let aboard2 = 0;
  for (const x of s.ships) if (x.cls === "drone" && x.bargeId === b.id) aboard2++;
  return bargeBaySlots(s) - aboard2;
}
function boardBargeBay(s, b) {
  let free = bayFree(s, b);
  for (const d of s.ships) {
    if (free <= 0) return;
    if (d.cls !== "drone" || d.mode !== "docked" || d.hull < maxHull(s, "drone") * 0.9) continue;
    d.mode = "carried";
    d.bargeId = b.id;
    d.pos = { ...b.pos };
    free--;
  }
}
function assignBargeBay(s, d, ctx2) {
  if (d.cls !== "drone" || bargeBaySlots(s) <= 0) return;
  for (const b of ctx2.byClass.barge) {
    if (b.mode === "station" && bayFree(s, b) > 0) {
      d.bargeId = b.id;
      return;
    }
  }
}
function carried(s, ship, dt, ctx2) {
  const b = ctx2.ships.get(ship.bargeId);
  if (!b || b.hull <= 0) {
    ship.bargeId = -1;
    ship.mode = "idle";
    return;
  }
  ship.pos.x = b.pos.x;
  ship.pos.y = b.pos.y;
  ship.pos.z = b.pos.z;
  if (b.mode === "docked") {
    ship.bargeId = -1;
    ship.mode = "docked";
    ship.pos = { ...s.carrier.pos };
    return;
  }
  const mh = maxHull(s, "drone");
  ship.hull = Math.min(mh, ship.hull + 0.05 * mh * dt);
  if (b.mode === "station" && ship.hull >= mh * 0.9) ship.mode = "idle";
}
function bayBarge(ship, ctx2) {
  if (ship.bargeId < 0) return null;
  const b = ctx2.ships.get(ship.bargeId);
  if (!b || b.hull <= 0 || b.mode === "docked") {
    ship.bargeId = -1;
    return null;
  }
  return b.mode === "station" ? b : null;
}
function dropContainer(s, b) {
  if (b.cargo <= 0) return;
  s.containers.push({
    id: s.nextId++,
    pos: { ...b.pos },
    cargo: b.cargo * CONTAINER_SHARE,
    cargoValue: b.cargoValue * CONTAINER_SHARE,
    ttl: CONTAINER_TTL
  });
  emit(s, "BargeWrecked", {});
}
function decayContainers(s, dt) {
  let live = 0;
  for (const c of s.containers) {
    c.ttl -= dt;
    if (c.ttl > 0 && c.cargo > 1e-6) s.containers[live++] = c;
  }
  s.containers.length = live;
}
function salvageJob(s, ship) {
  let best = null;
  let bd = Infinity;
  for (const c of s.containers) {
    const claimed = s.ships.some(
      (x) => x !== ship && x.cls === "hauler" && x.mode === "toDropoff" && x.targetId === c.id
    );
    if (claimed) continue;
    const d = dist2(ship.pos, c.pos);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}
function pickAsteroid(s, ship, ctx2, mining) {
  const list = s.asteroids;
  const maxV = ctx2.maxValue * (ctx2.veins.size > 0 ? VEIN_BONUS : 1);
  const charted = s.recon.hazards;
  const needCover = mining === "safe" && s.systems[s.systemId].tier > 1;
  let best = -1;
  let bestScore = -Infinity;
  ctx2.asteroidGrid.rings(
    ship.pos,
    (d) => (mining === "safe" ? maxV / (d + 8) : maxV * maxV / (d + 25)) >= bestScore,
    (i) => {
      const a = list[i];
      if (a.ore <= 0) return;
      const crowd = ctx2.miners.get(a.id) ?? 0;
      if (crowd >= 3) return;
      const d = dist(ship.pos, a.pos);
      const v = ctx2.veins.has(a.id) ? a.value * VEIN_BONUS : a.value;
      let score;
      if (mining === "safe") {
        score = v / (d + 8) - crowd * 0.05;
        if (score < bestScore || score === bestScore && i > best) return;
        if (inHazard(s, a.pos) || needCover && !covered(s, a.pos, ctx2)) return;
      } else {
        score = v * v / (d + 25) - crowd * 0.2;
        if (score < bestScore || score === bestScore && i > best) return;
        if (charted.length > 0 && inChartedHazard(s, a.pos)) return;
      }
      if (score > bestScore || score === bestScore && i < best) {
        bestScore = score;
        best = i;
      }
    }
  );
  return best < 0 ? null : list[best];
}
function inChartedHazard(s, p) {
  for (const i of s.recon.hazards) {
    const h = s.hazards[i];
    if (h && dist2(h.pos, p) < h.radius * h.radius) return true;
  }
  return false;
}
function bestDropoff(s, ship, ctx2) {
  const bay = bayBarge(ship, ctx2);
  if (bay && bay.cargo < cargoCap(s, "barge", bay) - 1) return bay;
  if (!card(s, ctx2, "unloadAtBarge", ship)) return null;
  let best = null;
  let bd = dist(ship.pos, s.carrier.pos);
  for (const b of ctx2.byClass.barge) {
    if (b.mode !== "station") continue;
    if (b.cargo >= cargoCap(s, "barge", b) - 1) continue;
    const d = dist(ship.pos, b.pos);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}
function drone(s, ship, dt, ctx2, mining) {
  const cap = cargoCap(s, "drone", ship);
  const v = speed(s, ship) * dt;
  if (ship.mode === "toCarrier" || ship.mode === "toDropoff" || ship.cargo >= cap - 1e-6) {
    if (ship.mode !== "toDropoff" && ship.mode !== "toCarrier") {
      const b = bestDropoff(s, ship, ctx2);
      ship.mode = b ? "toDropoff" : "toCarrier";
      ship.targetId = b ? b.id : CARRIER;
    }
    if (ship.mode === "toDropoff") {
      const b = ctx2.ships.get(ship.targetId);
      if (!b || b.mode !== "station" || b.cargo >= cargoCap(s, "barge", b) - 1) {
        ship.mode = "toCarrier";
        ship.targetId = CARRIER;
        return;
      }
      if (moveToward(ship.pos, b.pos, v, 2.5)) {
        transfer(ship, b, cargoCap(s, "barge", b));
        if (ship.cargo === 0) ship.mode = "idle";
      }
      return;
    }
    if (moveToward(ship.pos, s.carrier.pos, v, DOCK_RADIUS * 0.6)) {
      if (unloadAtCarrier(s, ship)) ship.mode = "idle";
    }
    return;
  }
  let a = ctx2.asteroids.get(ship.targetId);
  if (ship.mode === "idle" || !a || a.ore <= 0) {
    a = pickAsteroid(s, ship, ctx2, mining) ?? void 0;
    if (!a && mining === "safe" && s.pirates.length === 0)
      a = pickAsteroid(s, ship, ctx2, "greedy") ?? void 0;
    if (!a && mining === "safe" && ship.cargo === 0 && ship.cls === "drone" && pickAsteroid(s, ship, ctx2, "greedy")) {
      s.noCoverAt = s.time;
      ship.idleUntil = s.time + COVER_BACKOFF;
    }
    if (!a) {
      const bay = bayBarge(ship, ctx2);
      if (ship.cargo > 0) ship.mode = "toCarrier";
      else if (bay) {
        if (moveToward(ship.pos, bay.pos, speed(s, ship) * dt, 2)) ship.mode = "carried";
      } else goHome(s, ship, dt);
      return;
    }
    ship.targetId = a.id;
    ship.mode = "toAsteroid";
    ctx2.miners.set(a.id, (ctx2.miners.get(a.id) ?? 0) + 1);
  }
  if (ship.mode === "toAsteroid") {
    if (moveToward(ship.pos, a.pos, v, a.radius + 1)) ship.mode = "mining";
    return;
  }
  if (ship.mode === "mining") {
    const amt = Math.min(a.ore, miningRate(s, ctx2, ship) * dt, cap - ship.cargo);
    a.ore -= amt;
    ship.cargo += amt;
    ship.cargoValue += amt * a.value * DRILL_VALUE ** modCount(ship, "drill");
    if (a.ore <= 0) {
      a.ore = 0;
      a.respawn = 40 + rand(s) * 40;
      ship.mode = "idle";
    }
    return;
  }
  ship.mode = "idle";
}
function oreNear(s, p, r, ctx2) {
  let v = 0;
  const r2 = r * r;
  if (ctx2) {
    ctx2.asteroidGrid.rings(
      p,
      (d) => d < r,
      (i) => {
        const a = s.asteroids[i];
        if (dist2(a.pos, p) < r2) v += a.ore * a.value;
      }
    );
    return v;
  }
  for (const a of s.asteroids) if (dist2(a.pos, p) < r2) v += a.ore * a.value;
  return v;
}
function barge(s, ship, dt, ctx2, mining) {
  const cap = cargoCap(s, "barge", ship);
  const v = speed(s, ship) * dt;
  const haulersExist = ctx2.byClass.hauler.length > 0;
  if (ship.mode === "toCarrier" || ship.cargo >= cap * 0.98 && !haulersExist) {
    ship.mode = "toCarrier";
    if (moveToward(ship.pos, s.carrier.pos, v, DOCK_RADIUS)) {
      unloadAtCarrier(s, ship);
      ship.mode = "idle";
    }
    return;
  }
  if (!ship.station || ship.mode === "station" && Math.floor(s.time * 10) % 50 === ship.id % 50 && oreNear(s, ship.station, 14, ctx2) < 200) {
    ship.station = pickStation(s, ship, ctx2, mining);
    ship.mode = "idle";
  }
  if (!ship.station) {
    if (ship.cargo > 0) ship.mode = "toCarrier";
    else goHome(s, ship, dt);
    return;
  }
  if (ship.mode !== "station") {
    if (moveToward(ship.pos, ship.station, v, 0.5)) ship.mode = "station";
  }
}
function pickStation(s, ship, ctx2, mining) {
  let best = null;
  let bs = -Infinity;
  const others = ctx2.byClass.barge.filter((x) => x.id !== ship.id && x.station);
  const sys = s.systems[s.systemId];
  for (const c of clusterCenters(sys)) {
    const d = dist(c, s.carrier.pos);
    if (mining === "safe" && d > 55) continue;
    if (inHazard(s, c)) continue;
    if (others.some((o) => dist(o.station, c) < 12)) continue;
    const value = oreNear(s, c, 14, ctx2);
    if (value < 100) continue;
    const score = (mining === "greedy" ? value : value / (d + 20)) * (covered(s, c, ctx2) ? 1.2 : 1);
    if (score > bs) {
      bs = score;
      best = { x: c.x * 0.85, y: c.y, z: c.z * 0.85 };
    }
  }
  return best;
}
function haulerJob(s, ship, ctx2) {
  const calls = ctx2.cards.callHauler;
  let best = null;
  let bf = 0;
  for (const b of ctx2.byClass.barge) {
    if (b.mode !== "station") continue;
    if (ctx2.haulerClaims.has(b.id) && ship.targetId !== b.id) continue;
    const fill = b.cargo / cargoCap(s, "barge", b);
    if (fill > bf && (fill >= 0.98 || calls.length > 0 && firing(s, calls, b, ctx2))) {
      bf = fill;
      best = b;
    }
  }
  return best;
}
function hauler(s, ship, dt, ctx2) {
  const cap = cargoCap(s, "hauler", ship);
  const v = speed(s, ship) * dt;
  if (ship.mode === "toCarrier") {
    if (moveToward(ship.pos, s.carrier.pos, v, DOCK_RADIUS)) {
      if (unloadAtCarrier(s, ship)) ship.mode = "idle";
    }
    return;
  }
  if (ship.mode === "toBarge") {
    const b = ctx2.ships.get(ship.targetId);
    if (!b || b.mode !== "station") {
      ship.mode = ship.cargo > 0 ? "toCarrier" : "idle";
      return;
    }
    if (moveToward(ship.pos, b.pos, v, 2.5)) {
      transfer(b, ship, cap);
      ship.mode = "toCarrier";
    }
    return;
  }
  if (ship.mode === "toDropoff") {
    const c = s.containers.find((x) => x.id === ship.targetId);
    if (!c) {
      ship.mode = ship.cargo > 0 ? "toCarrier" : "idle";
      return;
    }
    if (moveToward(ship.pos, c.pos, v, 2.5)) {
      const amt = Math.min(c.cargo, cap - ship.cargo);
      const val = c.cargoValue / c.cargo * amt;
      ship.cargo += amt;
      ship.cargoValue += val;
      c.cargo -= amt;
      c.cargoValue -= val;
      ship.mode = "toCarrier";
    }
    return;
  }
  const job = haulerJob(s, ship, ctx2);
  if (job) {
    ship.mode = "toBarge";
    ship.targetId = job.id;
    ctx2.haulerClaims.add(job.id);
    return;
  }
  const wreck = ship.cargo < cap * 0.5 ? salvageJob(s, ship) : null;
  if (wreck) {
    ship.mode = "toDropoff";
    ship.targetId = wreck.id;
    return;
  }
  if (ship.cargo > 0) {
    ship.mode = "toCarrier";
    return;
  }
  if (card(s, ctx2, "park", ship)) goHome(s, ship, dt);
  else moveToward(ship.pos, s.carrier.pos, v, 8);
}
function harvester(s, ship, dt, ctx2) {
  const sys = s.systems[s.systemId];
  const v = speed(s, ship) * dt;
  if (!sys.gasGiant) {
    goHome(s, ship, dt);
    return;
  }
  const cap = cargoCap(s, "harvester", ship);
  const storm = h2Storm(s);
  if (card(s, ctx2, "shelter", ship)) {
    if (ship.h2 > 0) ship.mode = "toCarrier";
    else {
      goHome(s, ship, dt);
      return;
    }
  }
  if (ship.h2 >= cap || ship.mode === "toCarrier") {
    ship.mode = "toCarrier";
    if (moveToward(ship.pos, s.carrier.pos, v, DOCK_RADIUS)) {
      unloadAtCarrier(s, ship);
      ship.mode = "idle";
    }
    return;
  }
  const g = gasGiantPos(sys);
  if (moveToward(ship.pos, g, v, 30)) {
    ship.mode = "station";
    ship.h2 = Math.min(
      cap,
      ship.h2 + 1.2 * (storm ? H2_STORM_YIELD : 1) * LASER_RATE ** modCount(ship, "laser") * boardEffects(ship).mining * dt
    );
  } else ship.mode = "toAsteroid";
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/routeinfo.ts
var ROUTE_RATES = [1, 2, 5, 10];
var MAX_ROUTES = 6;
var ENERGY_FLOOR = 0.25;
function interceptChance(g, fromSystem, toSystem) {
  if (fromSystem === toSystem) return 0;
  const a = g.systems[fromSystem];
  const b = g.systems[toSystem];
  if (!a || !b) return 0;
  const hops = 1 + Math.abs(a.distance - b.distance);
  const tier = Math.max(a.tier, b.tier);
  return Math.min(0.5, 0.03 * hops + 0.05 * (tier - 1));
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/routes.ts
var ROUTE_STEP_S = 1;
function addRoute(g, from, to, resource, rate) {
  const has = (id2) => g.ops.some((o) => o.id === id2);
  if (!has(from) || !has(to) || from === to || !ROUTE_RESOURCES.includes(resource) || !ROUTE_RATES.includes(rate) || g.routes.some((r) => r.from === from && r.to === to && r.resource === resource))
    return "Invalid route";
  if (g.routes.length >= MAX_ROUTES) return "Too many routes";
  const id = g.nextId++;
  g.routes.push({
    id,
    from,
    to,
    resource,
    rate,
    rng: g.seed ^ Math.imul(id, 2654435761) | 0,
    moved: 0,
    lost: 0
  });
  return null;
}
function removeRoute(g, id) {
  const i = g.routes.findIndex((r) => r.id === id);
  if (i < 0) return "No such route";
  g.routes.splice(i, 1);
  return null;
}
function stepRoutes(g) {
  if (g.routes.length === 0) return;
  const perStep = Math.round(ROUTE_STEP_S * TICK_HZ);
  const tick = Math.round(g.time * TICK_HZ);
  if (tick % perStep !== 0) return;
  routeTick(g, ROUTE_STEP_S);
}
function routeTick(g, dt) {
  const transfer2 = dt * (1 + admiraltyEffect(g, "admLogistics"));
  for (const r of g.routes) {
    const src = g.ops.find((o) => o.id === r.from);
    const dst = g.ops.find((o) => o.id === r.to);
    if (!src || !dst) continue;
    const a = bind(g, src);
    const b = bind(g, dst);
    const from = a.carrier;
    const to = b.carrier;
    let have;
    let room;
    if (r.resource === "ore") {
      have = from.ore;
      room = carrierStorage(b) - to.ore;
    } else if (r.resource === "h2") {
      have = from.h2;
      room = Infinity;
    } else {
      have = Math.max(0, from.energy - ENERGY_FLOOR * maxEnergy(a));
      room = maxEnergy(b) - to.energy;
    }
    const amt = Math.min(r.rate * transfer2, have, room);
    if (!(amt > 1e-9)) continue;
    const [roll, next] = mulberry(r.rng);
    r.rng = next;
    let value = 0;
    if (r.resource === "ore") {
      value = from.oreValue / from.ore * amt;
      from.ore -= amt;
      from.oreValue -= value;
      if (from.ore < 1e-6) {
        from.ore = 0;
        from.oreValue = 0;
      }
    } else if (r.resource === "h2") from.h2 -= amt;
    else from.energy -= amt;
    if (roll < interceptChance(g, src.systemId, dst.systemId)) {
      r.lost += amt;
      continue;
    }
    r.moved += amt;
    if (r.resource === "ore") {
      to.ore += amt;
      to.oreValue += value;
    } else if (r.resource === "h2") to.h2 += amt;
    else to.energy += amt;
  }
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/warp.ts
function carrierDisabled(s) {
  emit(s, "EmergencyJump", {});
  const lost = s.ships.filter((x) => x.mode !== "docked");
  for (const l of lost) destroyShip(s, l, "emergencyJump");
  s.ships = s.ships.filter((x) => x.mode === "docked");
  s.carrier.hull = s.carrier.maxHull * 0.5;
  s.carrier.shield = 0;
  s.carrier.ore = 0;
  s.carrier.oreValue = 0;
  s.warp = null;
  enterSystem(s, 0);
}
function warpStep(s, dt) {
  if (!s.warp) return;
  s.warp.charge -= dt;
  if (s.warp.charge > 0) return;
  executeJump(s);
}
function aboard(s, ship, byId) {
  const host = ship.mode === "carried" ? byId.get(ship.bargeId) : ship;
  if (!host || host.hull <= 0) return false;
  return host.mode === "docked" || dist(host.pos, s.carrier.pos) <= DOCK_RADIUS;
}
function leftBehind(s) {
  const byId = new Map(s.ships.map((x) => [x.id, x]));
  return s.ships.filter((x) => !aboard(s, x, byId));
}
function executeJump(s) {
  if (!s.warp) return;
  const target = s.warp.targetSystem;
  const outside = leftBehind(s);
  const lost = new Set(outside);
  for (const x of s.ships)
    if (x.mode !== "docked" && x.mode !== "carried" && !lost.has(x)) dock(s, x);
  for (const x of s.ships) if (x.mode === "carried" && !lost.has(x)) dock(s, x);
  for (const l of outside) destroyShip(s, l, "leftBehind");
  s.ships = s.ships.filter((x) => x.mode === "docked");
  s.warp = null;
  enterSystem(s, target);
  s.fx.push({ kind: "warp", a: copy(s.carrier.pos), b: copy(s.carrier.pos), ttl: 1.5 });
  for (const sh of s.ships) sh.pos = copy(s.carrier.pos);
  emit(s, "Warped", { system: s.systems[target].name });
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/world.ts
function power(s, dt, ctx2) {
  const c = s.carrier;
  const max = maxEnergy(s);
  let gain = solarRate(s) * (s.storm.active > 0 && !h2Storm(s) ? 1.6 : 1);
  if (lvl(s, "fusion") > 0 && c.h2 > 0 && c.energy < max) {
    const burn = Math.min(c.h2, FUSION_H2 * dt);
    c.h2 -= burn;
    gain += FUSION_RATE * (burn / (FUSION_H2 * dt));
  }
  c.energy = Math.min(max, c.energy + gain * dt);
  const due = upkeepRate(s) * dt;
  ctx2.powerShort = c.energy < due;
  c.energy = Math.max(0, c.energy - due);
  if (c.shield < 1 && c.energy > 0) {
    const mult = s.powerMode === "defense" ? 2 : s.powerMode === "income" ? 0.5 : 1;
    const regen = Math.min(
      1 - c.shield,
      SHIELD_REGEN * HULLS[c.hullClass].shield * (1 + SCALE_ENERGY_REACTOR * lvl(s, "reactor")) * mult * dt
    );
    const cost = regen * shieldHp(s) * SHIELD_REGEN_ENERGY_PER_HP;
    if (c.energy >= cost) {
      c.energy -= cost;
      c.shield += regen;
    }
  }
}
function refine(s, dt, ctx2) {
  const c = s.carrier;
  if (c.ore <= 0) return;
  const max = maxEnergy(s);
  let floor = s.powerMode === "defense" ? 0.5 * max : s.powerMode === "balanced" ? 0.15 * max : 0;
  if (card(s, ctx2, "reserveWarp", null)) {
    const sys = s.systems[s.systemId];
    floor = Math.max(floor, jumpCost(s, sys.distance, Math.max(0, sys.distance - 1)));
  }
  const avail = Math.max(0, c.energy - floor);
  const perOre = refineEnergy(s);
  const amount = Math.min(c.ore, refineThroughput(s) * dt, avail / perOre);
  if (amount <= 0) return;
  const value = c.oreValue / c.ore * amount;
  c.ore -= amount;
  c.oreValue -= value;
  if (c.ore < 1e-6) {
    c.ore = 0;
    c.oreValue = 0;
  }
  c.energy -= amount * perOre;
  s.credits += value;
  ctx2.income += value;
  ctx2.mining += value;
}
function hazards(s, dt) {
  const shield = 1 - SCALE_COMBAT_STORMSHIELDING * lvl(s, "stormShielding");
  const h2 = h2Storm(s);
  const solarStorm = s.storm.active > 0 && !h2;
  const gas = h2 ? gasGiantPos(s.systems[s.systemId]) : null;
  for (const sh of s.ships) {
    if (isStowed(sh)) continue;
    for (const h of s.hazards)
      if (dist2(h.pos, sh.pos) < h.radius * h.radius) damageShip(s, sh, h.dps * dt);
    if (solarStorm && dist(sh.pos, s.carrier.pos) > COVER_RADIUS)
      damageShip(s, sh, 0.6 * shield * dt);
    if (h2 && dist(sh.pos, gas) < H2_STORM_RADIUS) damageShip(s, sh, H2_STORM_DPS * shield * dt);
  }
}
function field(s, dt, ctx2) {
  const first = stateOf(s).ops.find((op) => op.asteroids === s.asteroids);
  if (first && first.id !== s.id) return;
  const sys = s.systems[s.systemId];
  let scouts = -1;
  let centers = null;
  let respawned = false;
  let clear = null;
  for (let i = 0; i < s.asteroids.length; i++) {
    const a = s.asteroids[i];
    if (a.ore > 0 || a.respawn <= 0) continue;
    a.respawn -= dt;
    if (a.respawn <= 0) {
      if (scouts < 0) {
        scouts = 0;
        for (const x of s.ships) if (x.cls === "scout" && x.mode !== "docked") scouts++;
      }
      centers ??= clusterCenters(sys);
      clear ??= centers.filter((cc) => s.hazards.every((h) => dist(cc, h.pos) > h.radius + 10));
      const pool = clear.length > 0 ? clear : centers;
      const c = pool[Math.floor(rand(s) * pool.length)];
      const fresh = spawnAsteroid(
        s,
        () => rand(s),
        c,
        sys,
        Math.min(0.3, scouts * 0.06 * (1 + SCALE_WORLD_SCOUTSURVEY * lvl(s, "scoutSurvey")))
      );
      s.asteroids[i] = fresh;
      respawned = true;
    }
  }
  if (respawned && ctx2) ctx2.asteroidGrid.build(s.asteroids);
}
function reserves(s, dt, ctx2) {
  const defs = reserveDefsView(s);
  for (const [cls2, min, cooldown] of defs) {
    if (min <= 0 || !s.unlocked.includes(cls2)) continue;
    const n = ctx2.byClass[cls2].length;
    if (n >= min) {
      s.reserveTimers[cls2] = cooldown;
      continue;
    }
    const t = (s.reserveTimers[cls2] ?? cooldown) - dt;
    s.reserveTimers[cls2] = t;
    if (t <= 0) {
      if (createShip(s, cls2)) {
        emit(s, "ReserveRebuilt", { cls: cls2 });
        const q = s.rebuildQueue;
        const i = q.findIndex((x) => x.cls === cls2);
        if (i >= 0) q.splice(i, 1);
      }
      s.reserveTimers[cls2] = cooldown;
    }
  }
}
function turnCarrier(s, dt) {
  const c = s.carrier;
  let dest = null;
  if (c.target && c.energy > maxEnergy(s) * 0.1 && dist(c.target, c.pos) > 0.5) {
    dest = c.target;
  } else if (s.pirates.length > 0) {
    let threat = null;
    let best = -Infinity;
    for (const p of s.pirates) {
      if (p.hull <= 0) continue;
      const d = dist(p.pos, c.pos);
      if (d > CARRIER_SENSOR * 2) continue;
      const score = p.hull - d * 0.01;
      if (score > best) {
        best = score;
        threat = p;
      }
    }
    if (threat) dest = threat.pos;
  }
  if (!dest) return;
  const desired = Math.atan2(dest.x - c.pos.x, dest.z - c.pos.z);
  c.heading = shortestArc(0, turnToward(c.heading, desired, CARRIER_TURN_RATE * dt));
}
function drift(s, dt, ctx2) {
  if (s.warp) return;
  const c = s.carrier;
  if (c.stance === "followRich" && (!c.target || Math.round(s.time / DT) % 300 === 0)) {
    let best = null;
    let bv = 0;
    for (const cc of clusterCenters(s.systems[s.systemId])) {
      if (inHazard(s, cc)) continue;
      const v = oreNear(s, cc, 14, ctx2) / (dist(cc, c.pos) + 30);
      if (v > bv) {
        bv = v;
        best = cc;
      }
    }
    if (best) {
      const d = dist(best, c.pos) || 1;
      const f = Math.max(0, (d - 12) / d);
      c.target = { x: c.pos.x + (best.x - c.pos.x) * f, y: 0, z: c.pos.z + (best.z - c.pos.z) * f };
    } else c.target = null;
  }
  if (c.stance === "hold") c.target = null;
  if (c.target && c.energy > maxEnergy(s) * 0.1) {
    if (!moveToward(c.pos, c.target, 1.2 * (1 + SCALE_SPEED_DRIFT * lvl(s, "sublight")) * dt))
      c.energy -= 1 * dt;
  }
  turnCarrier(s, dt);
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/tick.ts
function stepSim(s, dt = DT) {
  s.time += dt;
  stepOp(s, dt);
  stepRoutes(stateOf(s));
}
function stepOp(s, dt = DT) {
  const ctx2 = buildCtx(s);
  let live = 0;
  for (const f of s.fx) {
    f.ttl -= dt;
    if (f.ttl > 0) s.fx[live++] = f;
  }
  s.fx.length = live;
  power(s, dt, ctx2);
  const regen = carrierHullRegen(s);
  if (regen > 0 && s.carrier.hull < s.carrier.maxHull)
    s.carrier.hull = Math.min(s.carrier.maxHull, s.carrier.hull + regen * dt);
  threats(s, dt);
  launch(s, dt, ctx2);
  for (const ship of s.ships) {
    if (ship.mode === "docked") {
      ship.pos.x = s.carrier.pos.x;
      ship.pos.y = s.carrier.pos.y;
      ship.pos.z = s.carrier.pos.z;
      const mh = maxHull(s, ship.cls);
      ship.hull = Math.min(mh, ship.hull + dockRepair(s, ctx2, ship) * mh * dt);
      continue;
    }
    if (ship.mode === "carried") {
      carried(s, ship, dt, ctx2);
      continue;
    }
    behave(s, ship, dt, ctx2);
  }
  carrierTurrets(s, dt);
  pirateStep(s, dt, ctx2);
  hazards(s, dt);
  refine(s, dt, ctx2);
  field(s, dt, ctx2);
  decayContainers(s, dt);
  reserves(s, dt, ctx2);
  automation(s, dt);
  drift(s, dt, ctx2);
  let alive = 0;
  for (const sh of s.ships) {
    if (sh.hull > 0) s.ships[alive++] = sh;
    else {
      if (sh.cls === "barge") dropContainer(s, sh);
      destroyShip(s, sh, "destroyed");
    }
  }
  s.ships.length = alive;
  const tier = s.systems[s.systemId].tier;
  alive = 0;
  for (const p of s.pirates) {
    if (p.hull > 0) {
      s.pirates[alive++] = p;
      continue;
    }
    const salvage = Math.round(12 * tier * (p.maxHull / PIRATE_BASE.hull));
    s.credits += salvage;
    ctx2.income += salvage;
    s.stats.piratesKilled++;
    s.fx.push({ kind: "explosion", a: copy(p.pos), b: copy(p.pos), ttl: 0.8 });
  }
  s.pirates.length = alive;
  if (s.wave.active && s.pirates.length === 0) {
    s.wave.active = false;
    emit(s, "WaveRepelled", {});
  }
  if (s.carrier.hull <= 0) carrierDisabled(s);
  checkChallenge(s);
  s.stats.creditsEarned += ctx2.income;
  const a = Math.min(1, dt / 120);
  s.incomeAvg = s.incomeAvg * (1 - a) + ctx2.income / dt * a;
  s.miningIncomeAvg = s.miningIncomeAvg * (1 - a) + ctx2.mining / dt * a;
  warpStep(s, dt);
}
function checkChallenge(s) {
  const id = s.challenge;
  if (!id || challengeProgress(s) !== 1) return;
  const def = CHALLENGES[id];
  s.challenge = null;
  if (!s.challengesDone.includes(id)) {
    s.challengesDone.push(id);
    s.marks += def.marks;
    emit(s, "ChallengeComplete", { challenge: id, marks: def.marks });
  }
}
function hasHurtShip(s) {
  for (const x of s.ships) {
    if (!isStowed(x) && x.hull < maxHull(s, x.cls) * 0.85) return true;
  }
  return false;
}
function wantsLaunch(s, ship, ctx2) {
  if (recalled(ctx2, ship)) return false;
  const mh = maxHull(s, ship.cls);
  if (ship.hull < mh * 0.9) return false;
  const sys = s.systems[s.systemId];
  switch (ship.cls) {
    case "barge":
      return s.pirates.length === 0;
    case "hauler":
      return !card(s, ctx2, "park", ship) || haulerJob(s, ship, ctx2) !== null || s.containers.length > 0;
    case "harvester":
      return sys.gasGiant && lvl(s, "fusion") > 0 && s.pirates.length === 0;
    case "repair":
      return hasHurtShip(s);
    case "drone":
      return !ship.idleUntil || s.time >= ship.idleUntil;
    default:
      return true;
  }
}
function launchRank(order2, cls2) {
  const i = order2.indexOf(cls2);
  return i < 0 ? 99 : i;
}
function launch(s, dt, ctx2) {
  const hold = ctx2.powerShort;
  for (const h of s.hangars) {
    h.launchTimer -= dt;
    if (h.launchTimer > 0 || hold) continue;
    let next = null;
    let bestRank = Infinity;
    for (const it of h.items) {
      const sh = ctx2.ships.get(it.shipId);
      if (!sh || sh.mode !== "docked") continue;
      const r = launchRank(h.launchOrder, sh.cls);
      if (r >= bestRank) continue;
      if (wantsLaunch(s, sh, ctx2)) {
        next = sh;
        bestRank = r;
        if (bestRank === 0) break;
      }
    }
    if (!next) continue;
    next.mode = "idle";
    const off = onSphere(() => rand(s), 3, 0.5);
    next.pos = {
      x: s.carrier.pos.x + off.x,
      y: s.carrier.pos.y + off.y,
      z: s.carrier.pos.z + off.z
    };
    if (next.cls === "barge") boardBargeBay(s, next);
    else assignBargeBay(s, next, ctx2);
    h.launchTimer = HANGAR_TYPES[h.type].launchInterval * (1 - SCALE_ENERGY_LAUNCHINTERVAL * lvl(s, "bays")) * (1 - repeatEffect(s, "deepLaunch"));
  }
}
function behave(s, ship, dt, ctx2) {
  const st = stanceOf(s, ctx2, ship);
  const mh = maxHull(s, ship.cls);
  const recall = recalled(ctx2, ship);
  if (recall) ship.mode = "recall";
  if (ship.mode === "recall" || ship.mode === "retreat") {
    if (!recall && ship.mode === "recall") ship.mode = "idle";
    else {
      goHome(s, ship, dt);
      return;
    }
  }
  if (ctx2.powerShort && ship.mode === "idle" && ship.cargo === 0 && ship.h2 === 0) {
    ship.mode = "retreat";
    goHome(s, ship, dt);
    return;
  }
  if (st.underFire === "retreatHull" && ship.hull < mh * st.retreatAt) {
    ship.mode = "retreat";
    emit(s, "ShipRetreating", { cls: ship.cls });
    return;
  }
  const threat = nearestPirate(s, ship.pos, ship.cls === "fighter" ? 0 : 18);
  if (threat && st.underFire === "retreatCargo" && ship.cargo > 0 && ship.cls !== "barge") {
    ship.mode = "toCarrier";
  }
  if (threat && st.engagement === "passive" && ship.cls !== "fighter") {
    moveAway(ship.pos, threat.pos, speed(s, ship) * dt);
    return;
  }
  if (card(s, ctx2, "fallBack", ship)) {
    ship.mode = "retreat";
    if (ship.cls === "barge") emit(s, "BargeFallback", {});
    else emit(s, "ShipRetreating", { cls: ship.cls });
    return;
  }
  switch (ship.cls) {
    case "drone":
      return drone(s, ship, dt, ctx2, st.mining);
    case "barge":
      return barge(s, ship, dt, ctx2, st.mining);
    case "hauler":
      return hauler(s, ship, dt, ctx2);
    case "fighter":
      return fighter(s, ship, dt, ctx2, st.engagement);
    case "scout":
      return scout(s, ship, dt, ctx2);
    case "repair":
      return repairDrone(s, ship, dt, ctx2);
    case "harvester":
      return harvester(s, ship, dt, ctx2);
  }
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/warpReason.ts
function warpBlocked(s, systemId) {
  if (s.warp) return "Already charging a jump";
  const from = s.systems[s.systemId];
  const to = s.systems[systemId];
  if (!to || !to.discovered || to.id === from.id) return "Unknown system";
  const cost = jumpCost(s, from.distance, to.distance);
  if (!warpPayment(cost, s.carrier.energy, s.carrier.h2))
    return `Needs ${cost} energy (or H2 to cover the gap)`;
  return null;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/shipyard.ts
function hasShipyard(s) {
  return s.systems[s.systemId].tier === 1;
}
var baseSlots = (hull, index, bonus) => (index < HULLS[hull].start.length ? HULLS[hull].slots : HULLS[hull].newSlots) + bonus;
function refit(s, to) {
  const from = s.carrier.hullClass;
  if (!hasShipyard(s)) return "Refit needs a shipyard: return to a starter system";
  if (!s.hulls.includes(to)) return "Hull not unlocked";
  if (to === from) return null;
  if (s.warp) return "Cancel the warp first";
  if (s.credits < REFIT_COST) return "Not enough credits";
  const saved = structuredClone(s.hangars);
  const savedHome = new Map(s.ships.map((x) => [x.id, x.hangarId]));
  const bonus = lvl(s, "slots");
  const displaced = [];
  s.hangars.forEach((h, i) => {
    h.slots = Math.max(1, h.slots - baseSlots(from, i, bonus) + baseSlots(to, i, bonus));
    for (const it of h.items) {
      const ship = s.ships.find((x) => x.id === it.shipId);
      if (!ship || it.start + SHIP_STATS[ship.cls].slots > h.slots) displaced.push(it.shipId);
    }
    h.items = h.items.filter((it) => !displaced.includes(it.shipId));
  });
  const sell = [];
  for (const id of displaced) {
    const ship = s.ships.find((x) => x.id === id);
    if (!ship) continue;
    let placed = false;
    for (const h of s.hangars) {
      const start = firstFit(s, h, ship.cls);
      if (start < 0) continue;
      h.items.push({ shipId: id, start });
      ship.hangarId = h.id;
      placed = true;
      break;
    }
    if (!placed) {
      if (ship.mode !== "docked") {
        saved.forEach((h, i) => Object.assign(s.hangars[i], h));
        for (const x of s.ships) x.hangarId = savedHome.get(x.id) ?? x.hangarId;
        return "Recall launched ships first: they no longer fit";
      }
      sell.push(ship.id);
    }
  }
  for (const id of sell) {
    const ship = s.ships.find((x) => x.id === id);
    s.credits += Math.round(SHIP_STATS[ship.cls].cost * 0.5);
    s.ships = s.ships.filter((x) => x.id !== id);
    for (const x of s.ships) {
      if (x.bargeId === id) x.bargeId = -1;
      if (x.escortId === id) x.escortId = -1;
      if (x.targetId === id) x.targetId = -1;
    }
    for (const p of s.pirates) if (p.targetId === id) p.targetId = -2;
  }
  s.credits -= REFIT_COST;
  const c = s.carrier;
  const frac2 = c.hull / c.maxHull;
  c.hullClass = to;
  c.maxHull = carrierMaxHull(s);
  c.hull = frac2 * c.maxHull;
  c.energy = Math.min(c.energy, maxEnergy(s));
  return null;
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/orders.ts
function apply(g, c) {
  const op = g.ops.find((o) => o.id === c.carrierId);
  if (!op) return "No such carrier";
  return order(bind(g, op), c);
}
function order(s, c) {
  switch (c.type) {
    case "buyShip": {
      if (!s.unlocked.includes(c.cls)) return "Not unlocked yet";
      const banned = shipBanned(s, c.cls);
      if (banned) return banned;
      const cost = shipCost(s, c.cls);
      if (s.credits < cost) return "Not enough credits";
      const ship = createShip(s, c.cls, c.hangarId, c.start);
      if (!ship) return "No free hangar slots";
      s.credits -= cost;
      fitLoadout(s, ship);
      return null;
    }
    case "addRoute":
      return addRoute(stateOf(s), s.id, c.to, c.resource, c.rate);
    case "removeRoute":
      return removeRoute(stateOf(s), c.routeId);
    case "scrapShip": {
      const ship = s.ships.find((x) => x.id === c.shipId);
      if (!ship) return "No such ship";
      if (ship.mode !== "docked") return "Ship must be docked";
      s.credits += Math.round(SHIP_STATS[ship.cls].cost * SCRAP_REFUND);
      s.ships = s.ships.filter((x) => x.id !== ship.id);
      removeFromHangars(s, ship.id);
      return null;
    }
    case "fitModule": {
      const ship = s.ships.find((x) => x.id === c.shipId);
      if (!ship) return "No such ship";
      if (ship.mode !== "docked") return "Ship must be docked";
      if (c.slot < 0 || c.slot >= MODULE_SLOTS[ship.cls]) return "No such module slot";
      if (c.module === null) {
        if (c.slot < ship.modules.length) ship.modules.splice(c.slot, 1);
        return null;
      }
      if (ship.modules[c.slot] === c.module) return null;
      const locked = moduleLocked(c.module, ship.cls, s.stats.furthestTier);
      if (locked) return locked;
      const cost = MODULES[c.module].cost;
      if (s.credits < cost) return "Not enough credits";
      s.credits -= cost;
      if (c.slot < ship.modules.length) ship.modules[c.slot] = c.module;
      else ship.modules.push(c.module);
      return null;
    }
    case "moveShip":
      return moveShip(s, c.shipId, c.hangarId, c.start) ? null : "Does not fit there";
    case "buySlot": {
      const h = s.hangars.find((x) => x.id === c.hangarId);
      if (!h) return "No such hangar";
      const cost = HANGAR_SLOT_COST(h.slots);
      if (s.credits < cost) return "Not enough credits";
      s.credits -= cost;
      h.slots++;
      return null;
    }
    case "buyCarrier": {
      const g = stateOf(s);
      const n = g.ops.length;
      if (n >= carrierSlots(g)) return "No free carrier slot";
      const cost = CARRIER_COST(n);
      if (g.credits < cost) return "Not enough credits";
      g.credits -= cost;
      addCarrier(g);
      return null;
    }
    case "buyHangar": {
      const cost = NEW_HANGAR_COST(s.hangars.length);
      {
        const locked = hangarLocked(c.hangarType, s.stats.furthestTier);
        if (locked) return locked;
      }
      if (s.credits < cost) return "Not enough credits";
      s.credits -= cost;
      const id = Math.max(...stateOf(s).ops.flatMap((o) => o.hangars.map((h) => h.id))) + 1;
      s.hangars.push({
        id,
        type: c.hangarType,
        slots: HULLS[s.carrier.hullClass].newSlots + lvl(s, "slots"),
        items: [],
        stance: {},
        launchOrder: ["fighter", "scout", "drone", "repair", "hauler", "barge", "harvester"],
        launchTimer: 0,
        target: {}
      });
      emit(s, "HangarInstalled", { hangarType: c.hangarType });
      return null;
    }
    case "retrofitHangar": {
      const h = s.hangars.find((x) => x.id === c.hangarId);
      if (!h || h.type === c.hangarType) return null;
      {
        const locked = hangarLocked(c.hangarType, s.stats.furthestTier);
        if (locked) return locked;
      }
      if (s.credits < RETROFIT_COST) return "Not enough credits";
      s.credits -= RETROFIT_COST;
      h.type = c.hangarType;
      return null;
    }
    case "setLaunchOrder": {
      const h = s.hangars.find((x) => x.id === c.hangarId);
      if (h) h.launchOrder = c.order;
      return null;
    }
    case "setStance": {
      const target = c.scope === "fleet" ? s.doctrine.fleet : typeof c.scope === "number" ? s.hangars.find((h) => h.id === c.scope)?.stance : s.doctrine.byClass[c.scope] ??= {};
      if (!target) return "No such scope";
      if (c.patch?.engagement !== void 0 && !engagementUnlocked(s))
        return "Engagement stances need fighters or tactical doctrine";
      if (c.patch === null) {
        if (c.scope !== "fleet" && c.key) delete target[c.key];
        return null;
      }
      Object.assign(target, c.patch);
      return null;
    }
    case "setAlert": {
      if (c.kind === "Legacy") return "No such event";
      if (c.scope === "fleet") {
        if (c.mode === null) delete s.alerts.fleet[c.kind];
        else s.alerts.fleet[c.kind] = c.mode;
        return null;
      }
      const over = s.alerts.byCarrier[c.scope] ??= {};
      if (c.mode === null) delete over[c.kind];
      else over[c.kind] = c.mode;
      if (Object.keys(over).length === 0) delete s.alerts.byCarrier[c.scope];
      return null;
    }
    case "addCard": {
      if (s.cards.length >= cardSlots(s)) return "All card slots are in use";
      const card2 = structuredClone(c.card);
      const err = checkCard(s, card2);
      if (err) return err;
      s.cards.push({ ...card2, id: nextCardId(s) });
      return null;
    }
    case "updateCard": {
      const i = s.cards.findIndex((x) => x.id === c.id);
      if (i < 0) return "No such card";
      const card2 = structuredClone(c.card);
      const err = checkCard(s, card2);
      if (err) return err;
      s.cards[i] = { ...card2, id: c.id };
      return null;
    }
    case "moveCard": {
      const i = s.cards.findIndex((x) => x.id === c.id);
      if (i < 0) return "No such card";
      const to = Math.max(0, Math.min(s.cards.length - 1, Math.floor(c.to) || 0));
      const [card2] = s.cards.splice(i, 1);
      s.cards.splice(to, 0, card2);
      return null;
    }
    case "deleteCard": {
      const i = s.cards.findIndex((x) => x.id === c.id);
      if (i < 0) return "No such card";
      s.cards.splice(i, 1);
      return null;
    }
    case "warp": {
      const blocked = warpBlocked(s, c.systemId);
      if (blocked) return blocked;
      const from = s.systems[s.systemId];
      const to = s.systems[c.systemId];
      const cost = jumpCost(s, from.distance, to.distance);
      const pay = warpPayment(cost, s.carrier.energy, s.carrier.h2);
      s.carrier.energy -= pay.energy;
      s.carrier.h2 -= pay.h2;
      const total = WARP_CHARGE * HULLS[s.carrier.hullClass].warpCharge * (1 - SCALE_ENERGY_WARPCHARGE * lvl(s, "warpCharge"));
      s.warp = { targetSystem: to.id, charge: total, total, paid: pay };
      emit(s, "WarpCharging", { system: to.name });
      return null;
    }
    case "cancelWarp": {
      if (!s.warp) return null;
      s.carrier.energy = Math.min(maxEnergy(s), s.carrier.energy + s.warp.paid.energy * 0.75);
      s.carrier.h2 += s.warp.paid.h2 * 0.75;
      s.warp = null;
      emit(s, "WarpCancelled", {});
      return null;
    }
    case "jumpNow":
      if (s.warp) executeJump(s);
      return null;
    case "setPower":
      s.powerMode = c.mode;
      return null;
    case "setCarrierStance":
      s.carrier.stance = c.stance;
      return null;
    case "refit":
      return refit(s, c.hull);
    case "upgradeRefinery": {
      if (s.carrier.refinery >= MAX_REFINERY) return "Refinery fully upgraded";
      const cost = REFINERY_COST(s.carrier.refinery);
      if (s.credits < cost) return "Not enough credits";
      s.credits -= cost;
      s.carrier.refinery++;
      return null;
    }
    case "buyAdmiralty":
      return buyAdmiralty(s, c.id) ? null : "Not enough Marks";
    case "buyResearch":
      return buyResearch(s, c.id) ? null : "Cannot research that yet";
    case "setAutomation": {
      const a = s.automation;
      const p = c.patch;
      if (p.autoBuy !== void 0) {
        if (p.autoBuy && !autoBuyUnlocked(s)) return "Research fleet requisition first";
        a.autoBuy = p.autoBuy;
      }
      if (p.autoRebuild !== void 0) {
        if (p.autoRebuild && !autoRebuildUnlocked(s)) return "Research replacement orders first";
        a.autoRebuild = p.autoRebuild;
        if (!p.autoRebuild) {
          for (const op of stateOf(s).ops) op.rebuildQueue.length = 0;
        }
      }
      if (p.creditFloor !== void 0) {
        if (!Number.isFinite(p.creditFloor)) return "Invalid credit floor";
        a.creditFloor = Math.max(0, Math.round(p.creditFloor));
      }
      return null;
    }
    case "setHangarTarget": {
      const h = s.hangars.find((x) => x.id === c.hangarId);
      if (!h) return "No such hangar";
      if (!SHIP_STATS[c.cls]) return "No such class";
      const n = Math.max(0, Math.min(h.slots, Math.floor(c.count) || 0));
      if (n === 0) delete h.target[c.cls];
      else h.target[c.cls] = n;
      return null;
    }
    case "setLoadout":
      return setLoadout(s, c.cls, c.modules);
    case "applyLoadout":
      applyLoadout(s, c.cls);
      return null;
  }
}

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/balance/policy.ts
function refineryIsLimit(s) {
  const fusion = lvl(s, "fusion") > 0 && s.carrier.h2 > 0 ? FUSION_RATE : 0;
  return refineThroughput(s) * refineEnergy(s) < solarRate(s) + fusion - upkeepRate(s);
}
var ACT_INTERVAL_TICKS = 10;
function shipCounts(s) {
  const n = Object.fromEntries(SHIP_CLASSES.map((c) => [c, 0]));
  for (const x of s.ships) n[x.cls]++;
  return n;
}
function buyShipOrRoom(s, cls2, newHangar) {
  if (s.credits < shipCost(s, cls2)) return false;
  const err = order(s, { type: "buyShip", cls: cls2 });
  if (err === null) return true;
  if (err !== "No free hangar slots") return false;
  const smallest = [...s.hangars].sort((a, b) => a.slots - b.slots)[0];
  if (smallest && (smallest.slots < SOFT_HANGAR_SLOTS || s.hangars.length >= SOFT_HANGARS))
    return order(s, { type: "buySlot", hangarId: smallest.id }) === null;
  return order(s, { type: "buyHangar", hangarType: newHangar }) === null;
}
function neighbour(s, dir) {
  const here = s.systems[s.systemId];
  const out = s.systems.filter((x) => x.discovered && x.distance === here.distance + dir);
  return out.sort((a, b) => Number(a.gasGiant) - Number(b.gasGiant) || a.id - b.id)[0] ?? null;
}
function jump(s, to) {
  const from = s.systems[s.systemId].distance;
  const cost = warpCost(from, s.systems[to].distance);
  const mode = s.carrier.energy >= cost ? "balanced" : "defense";
  if (s.powerMode !== mode) order(s, { type: "setPower", mode });
  return order(s, { type: "warp", systemId: to }) === null;
}
var STEADY_DEFAULTS = {
  dronesPerBarge: 8,
  fighterShare: 0.25,
  shipsToWarp: (d) => 10 + 6 * d,
  arrivalReserve: 1e3,
  calmBeforeWarp: 180,
  retreatShare: 0.25,
  lossWindow: 120
};
function steadyPolicy(p = {}) {
  const k = { ...STEADY_DEFAULTS, ...p };
  function want(s, n) {
    if (n.drone < 6) return "drone";
    if (n.barge * k.dronesPerBarge < n.drone - 4) return "barge";
    if (n.hauler < n.barge) return "hauler";
    if (s.unlocked.includes("scout") && n.scout < 1) return "scout";
    if (s.unlocked.includes("fighter") && n.fighter < Math.max(2, n.drone * k.fighterShare))
      return "fighter";
    if (s.unlocked.includes("repair") && n.repair < 1) return "repair";
    return "drone";
  }
  let lost = 0;
  let lastLoss = 0;
  let windowStart = 0;
  let windowLost = 0;
  let ceiling = Infinity;
  return {
    name: "steady",
    describe: "drones, a barge+hauler per 8 drones, 1 scout, fighters 1:4 once unlocked; warps out when big and calm, back when mauled",
    // No stance override: the default 'safe' drones now mine reliably in covered systems (#243).
    act(s) {
      if (autoRebuildUnlocked(s) && !s.automation.autoRebuild)
        order(s, { type: "setAutomation", patch: { autoRebuild: true } });
      if (s.stats.shipsLost > lost) {
        lost = s.stats.shipsLost;
        lastLoss = s.time;
      }
      if (s.time - windowStart >= k.lossWindow) {
        windowStart = s.time;
        windowLost = lost;
      }
      if (s.warp) return;
      const here = s.systems[s.systemId];
      const back = neighbour(s, -1);
      if (back && lost - windowLost > k.retreatShare * Math.max(10, s.ships.length)) {
        ceiling = here.distance - 1;
        windowLost = lost;
        if (jump(s, back.id)) return;
      }
      const target = neighbour(s, 1);
      const calm = s.time - lastLoss >= k.calmBeforeWarp && !s.wave.active && !s.wave.warning;
      if (target && target.distance <= ceiling && calm && s.ships.length >= k.shipsToWarp(target.distance) && s.credits >= (target.tier > here.tier ? k.arrivalReserve : 0) && jump(s, target.id))
        return;
      if (s.powerMode !== "balanced") order(s, { type: "setPower", mode: "balanced" });
      if (s.carrier.refinery < MAX_REFINERY && s.carrier.ore > 300 && refineryIsLimit(s) && s.credits >= REFINERY_COST(s.carrier.refinery))
        order(s, { type: "upgradeRefinery" });
      for (let i = 0; i < 5; i++) {
        const cls2 = want(s, shipCounts(s));
        if (!buyShipOrRoom(s, cls2, s.hangars.length % 2 ? "cargo" : "launch")) break;
      }
    }
  };
}
var POLICIES = {
  steady: () => steadyPolicy()
};

// ../../tmp/open-tas-ext-batch36/asteroid-fleet/src/sim/balance/harness.ts
var DEFAULT_OPTIONS = {
  hours: 4,
  seed: 42,
  rpDivisors: [RP_DIVISOR],
  sampleMinutes: 10,
  research: {}
};
function payout(s, divisor) {
  const base = Math.floor(Math.sqrt(s.stats.oreValueDelivered / divisor)) * s.stats.furthestTier;
  return Math.floor(base * researchMult(s));
}
var CLASS_LETTER = {
  drone: "d",
  barge: "b",
  hauler: "h",
  fighter: "f",
  scout: "s",
  repair: "r",
  harvester: "g"
};
var CLASS_KEY = SHIP_CLASSES.map((c) => CLASS_LETTER[c]).join("/");
var USAGE = `Usage: pnpm run balance [options]
  --hours <n>          game hours to simulate (default ${DEFAULT_OPTIONS.hours})
  --seed <n>           newGame seed (default ${DEFAULT_OPTIONS.seed})
  --rp-divisor <list>  comma-separated divisors to compare, e.g. 1e4,1e5,1e6 (default RP_DIVISOR = ${RP_DIVISOR})
  --sample <min>       minutes between table rows (default ${DEFAULT_OPTIONS.sampleMinutes})
  --policy <name>      scripted player: ${Object.keys(POLICIES).join(", ")} (default steady)
  --research <list>    starting research levels, e.g. autoRebuild=1,slots=2
  --json               print the result as JSON instead of a table`;
export {
  ACT_INTERVAL_TICKS,
  FUSION_RATE,
  MAX_REFINERY,
  MODULES,
  MODULE_SLOTS,
  REFINERY_COST,
  RP_DIVISOR,
  SHIP_CLASSES,
  SHIP_STATS,
  SOFT_HANGARS,
  SOFT_HANGAR_SLOTS,
  TICK_HZ,
  TIER_NAMES,
  apply,
  autoRebuildUnlocked,
  buyShipOrRoom,
  focused,
  jump,
  lvl,
  moduleLocked,
  neighbour,
  newGame,
  order,
  payout,
  refineEnergy,
  refineThroughput,
  shipCost,
  shipCounts,
  solarRate,
  steadyPolicy,
  stepSim,
  upkeepRate,
  warpCost
};
