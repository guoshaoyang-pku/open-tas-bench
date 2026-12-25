// Built-in maps & waves ported verbatim from:
// tower-defense/src/engine/levels/builtinMaps.ts
// tower-defense/src/engine/levels/builtinWaves.ts

function spawn(type, count, interval) {
  return [{ type, count, interval }];
}

function spawnMulti(...items) {
  return items;
}

const LV1_ROWS = [
  'S...............',
  '.               ',
  '.  #############',
  '.               ',
  '.               ',
  '.  #############',
  '.               ',
  '.               ',
  '.  #############',
  '.               ',
  '.               ',
  '...............E',
];

const LV2_ROWS = [
  'S...............',
  '.               ',
  '.#############..',
  '.               ',
  '.               ',
  '..#############.',
  '.               ',
  '.               ',
  '.#############..',
  '.               ',
  '.               ',
  '...............E',
];

const LV3_ROWS = [
  'S...............',
  '.##############.',
  '.              .',
  '.##########...#.',
  '.          .# .#',
  '.##########.#.#.',
  '.          .# .#',
  '.##########.#.#.',
  '.          .# .#',
  '.##########.#.#.',
  '.            .#.',
  '...............E',
];

const LV4_ROWS = [
  'S...............',
  '.               ',
  '.##############.',
  '.               ',
  '.##############.',
  '.               ',
  '.##############.',
  '.               ',
  '.##############.',
  '.               ',
  '.               ',
  '...............E',
];

const LV5_ROWS = [
  'S...............',
  '.               ',
  '.##############.',
  '.               ',
  '.              .',
  '.##############.',
  '.               ',
  '.##############.',
  '.              .',
  '.##############.',
  '.               ',
  '...............E',
];

const WAVES_LV1 = [
  { index: 1, spawns: spawn('normal', 5, 1000), bonus: 25 },
  { index: 2, spawns: spawn('normal', 8, 800), bonus: 25 },
  { index: 3, spawns: spawn('fast', 6, 700), bonus: 25 },
  { index: 4, spawns: spawnMulti({ type: 'normal', count: 5, interval: 800 }, { type: 'fast', count: 3, interval: 600 }), bonus: 25 },
  { index: 5, spawns: spawn('normal', 12, 600), bonus: 25 },
  { index: 6, spawns: spawn('fast', 10, 500), bonus: 25 },
  { index: 7, spawns: spawnMulti({ type: 'heavy', count: 2, interval: 1500 }, { type: 'normal', count: 5, interval: 600 }), bonus: 25 },
  { index: 8, spawns: spawn('fast', 15, 400), bonus: 25 },
  { index: 9, spawns: spawnMulti({ type: 'heavy', count: 4, interval: 1200 }, { type: 'normal', count: 8, interval: 500 }), bonus: 25 },
  { index: 10, spawns: spawn('boss', 1, 0), bonus: 100 },
];

const WAVES_LV2 = [
  { index: 1, spawns: spawn('normal', 8, 800), bonus: 25 },
  { index: 2, spawns: spawn('fast', 8, 600), bonus: 25 },
  { index: 3, spawns: spawnMulti({ type: 'normal', count: 8, interval: 600 }, { type: 'fast', count: 5, interval: 500 }), bonus: 25 },
  { index: 4, spawns: spawn('heavy', 4, 1000), bonus: 25 },
  { index: 5, spawns: spawnMulti({ type: 'fast', count: 12, interval: 400 }, { type: 'normal', count: 6, interval: 600 }), bonus: 25 },
  { index: 6, spawns: spawn('heavy', 6, 800), bonus: 25 },
  { index: 7, spawns: spawnMulti({ type: 'heavy', count: 4, interval: 1000 }, { type: 'fast', count: 8, interval: 400 }), bonus: 25 },
  { index: 8, spawns: spawn('normal', 20, 300), bonus: 25 },
  { index: 9, spawns: spawnMulti({ type: 'heavy', count: 6, interval: 800 }, { type: 'fast', count: 10, interval: 300 }), bonus: 25 },
  { index: 10, spawns: spawnMulti({ type: 'boss', count: 1, interval: 0 }, { type: 'fast', count: 8, interval: 400 }), bonus: 100 },
];

const WAVES_LV3 = [
  { index: 1, spawns: spawn('normal', 10, 700), bonus: 25 },
  { index: 2, spawns: spawn('fast', 12, 500), bonus: 25 },
  { index: 3, spawns: spawn('heavy', 5, 1000), bonus: 25 },
  { index: 4, spawns: spawnMulti({ type: 'fast', count: 15, interval: 300 }, { type: 'normal', count: 8, interval: 500 }), bonus: 25 },
  { index: 5, spawns: spawn('heavy', 8, 800), bonus: 25 },
  { index: 6, spawns: spawn('flying', 8, 600), bonus: 25 },
  { index: 7, spawns: spawnMulti({ type: 'heavy', count: 6, interval: 800 }, { type: 'flying', count: 10, interval: 400 }), bonus: 25 },
  { index: 8, spawns: spawn('fast', 20, 250), bonus: 25 },
  { index: 9, spawns: spawnMulti({ type: 'flying', count: 15, interval: 300 }, { type: 'heavy', count: 6, interval: 800 }), bonus: 25 },
  { index: 10, spawns: spawnMulti({ type: 'boss', count: 2, interval: 3000 }, { type: 'flying', count: 10, interval: 400 }), bonus: 100 },
];

const WAVES_LV4 = [
  { index: 1, spawns: spawn('normal', 12, 600), bonus: 25 },
  { index: 2, spawns: spawn('fast', 15, 400), bonus: 25 },
  { index: 3, spawns: spawn('heavy', 8, 800), bonus: 25 },
  { index: 4, spawns: spawn('flying', 12, 500), bonus: 25 },
  { index: 5, spawns: spawnMulti({ type: 'heavy', count: 8, interval: 700 }, { type: 'fast', count: 12, interval: 350 }), bonus: 25 },
  { index: 6, spawns: spawn('flying', 18, 350), bonus: 25 },
  { index: 7, spawns: spawnMulti({ type: 'heavy', count: 10, interval: 600 }, { type: 'flying', count: 12, interval: 400 }), bonus: 25 },
  { index: 8, spawns: spawn('fast', 25, 200), bonus: 25 },
  { index: 9, spawns: spawnMulti({ type: 'boss', count: 1, interval: 0 }, { type: 'flying', count: 12, interval: 400 }, { type: 'fast', count: 10, interval: 300 }), bonus: 25 },
  { index: 10, spawns: spawnMulti({ type: 'boss', count: 2, interval: 4000 }, { type: 'heavy', count: 8, interval: 600 }, { type: 'flying', count: 10, interval: 400 }), bonus: 100 },
];

const WAVES_LV5 = [
  { index: 1, spawns: spawn('normal', 15, 500), bonus: 25 },
  { index: 2, spawns: spawn('fast', 20, 300), bonus: 25 },
  { index: 3, spawns: spawn('heavy', 10, 600), bonus: 25 },
  { index: 4, spawns: spawn('flying', 15, 400), bonus: 25 },
  { index: 5, spawns: spawnMulti({ type: 'heavy', count: 8, interval: 600 }, { type: 'flying', count: 12, interval: 400 }), bonus: 25 },
  { index: 6, spawns: spawnMulti({ type: 'boss', count: 1, interval: 0 }, { type: 'fast', count: 15, interval: 300 }), bonus: 25 },
  { index: 7, spawns: spawnMulti({ type: 'flying', count: 20, interval: 300 }, { type: 'heavy', count: 8, interval: 600 }), bonus: 25 },
  { index: 8, spawns: spawnMulti({ type: 'boss', count: 2, interval: 3000 }, { type: 'heavy', count: 6, interval: 600 }), bonus: 25 },
  { index: 9, spawns: spawnMulti({ type: 'boss', count: 2, interval: 2500 }, { type: 'flying', count: 15, interval: 350 }, { type: 'fast', count: 10, interval: 300 }), bonus: 25 },
  { index: 10, spawns: spawnMulti({ type: 'boss', count: 3, interval: 3000 }, { type: 'heavy', count: 8, interval: 500 }, { type: 'flying', count: 10, interval: 400 }), bonus: 100 },
];

export const SCENARIOS = [
  {
    level_id: 'lv1_grasslands',
    name: 'Grasslands',
    difficulty: 'easy',
    rng_seed: 20260491,
    startGold: 150,
    startLives: 20,
    rows: LV1_ROWS,
    waves: WAVES_LV1,
  },
  {
    level_id: 'lv2_scurve',
    name: 'S-Curve',
    difficulty: 'easy',
    rng_seed: 20260492,
    startGold: 150,
    startLives: 20,
    rows: LV2_ROWS,
    waves: WAVES_LV2,
  },
  {
    level_id: 'lv3_spiral',
    name: 'Spiral',
    difficulty: 'medium',
    rng_seed: 20260493,
    startGold: 150,
    startLives: 20,
    rows: LV3_ROWS,
    waves: WAVES_LV3,
  },
  {
    level_id: 'lv4_zigzag',
    name: 'Zigzag',
    difficulty: 'hard',
    rng_seed: 20260494,
    startGold: 150,
    startLives: 20,
    rows: LV4_ROWS,
    waves: WAVES_LV4,
  },
  {
    level_id: 'lv5_boss_arena',
    name: 'Boss Arena',
    difficulty: 'hard',
    rng_seed: 20260495,
    startGold: 150,
    startLives: 20,
    rows: LV5_ROWS,
    waves: WAVES_LV5,
  },
  {
    level_id: 'lv5_tight_budget',
    name: 'Boss Arena (Tight Budget)',
    difficulty: 'extreme',
    rng_seed: 20260496,
    startGold: 100,
    startLives: 10,
    rows: LV5_ROWS,
    waves: WAVES_LV5,
  },
];
