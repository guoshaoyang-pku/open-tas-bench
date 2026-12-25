import { gridNumX, gridNumY } from './engine.mjs';

const cols = gridNumX; // 15
const rows = gridNumY; // 11

// Upstream orbit definitions from src/utils/config.ts
export const UPSTREAM_ORBIT = {
  1: [
    [1, 0],
    [1, rows - 1],
  ],
  2: [
    [0, 1],
    [cols - 4, 1],
    [cols - 4, 4],
    [6, 4],
    [6, 8],
    [cols - 2, 8],
    [cols - 2, rows - 1],
    [0, rows - 1],
  ],
  3: [
    [6, 0],
    [6, 5],
    [8, 5],
    [8, rows - 1],
  ],
};

// Upstream MAP_SETTING[3] from src/utils/config.ts
export const UPSTREAM_STAGE3_BLOCKS = [
  [5, 3],
  [5, 4],
  [6, 4],
  [7, 4],
  [8, 4],
  [7, 8],
  [8, 8],
  [9, 8],
];

export const SCENARIOS = [
  {
    level_id: 'stage1_standard',
    label: 'Upstream Stage 1 (Open Vertical)',
    stage: 1,
    orbit: UPSTREAM_ORBIT[1],
    blocks: [],
    initialTower: [5, 3],
    money: 1000,
    life: 1000,
    totalWaves: 10,
    waveCounts: { a: 10, b: 5, c: 10 },
    hpScalePerWave: 0.2,
    spawnIntervalTicks: 60,
    rng_seed: 101,
    maxTicks: 40000,
  },
  {
    level_id: 'stage1_tight_budget',
    label: 'Stage 1 Tight Budget (Maze Test)',
    stage: 1,
    orbit: UPSTREAM_ORBIT[1],
    blocks: [],
    initialTower: [5, 3],
    money: 300,
    life: 40,
    totalWaves: 10,
    waveCounts: { a: 10, b: 6, c: 12 },
    hpScalePerWave: 0.5,
    spawnIntervalTicks: 38,
    rng_seed: 202,
    maxTicks: 45000,
  },
  {
    level_id: 'stage2_winding',
    label: 'Upstream Stage 2 (Winding Orbit)',
    stage: 2,
    orbit: UPSTREAM_ORBIT[2],
    blocks: [],
    initialTower: [5, 3],
    money: 1000,
    life: 1000,
    totalWaves: 10,
    waveCounts: { a: 10, b: 5, c: 10 },
    hpScalePerWave: 0.2,
    spawnIntervalTicks: 60,
    rng_seed: 303,
    maxTicks: 45000,
  },
  {
    level_id: 'stage3_bunker',
    label: 'Upstream Stage 3 (Preset Blocks)',
    stage: 3,
    orbit: UPSTREAM_ORBIT[3],
    blocks: UPSTREAM_STAGE3_BLOCKS,
    initialTower: [5, 3],
    money: 1000,
    life: 1000,
    totalWaves: 10,
    waveCounts: { a: 10, b: 5, c: 10 },
    hpScalePerWave: 0.2,
    spawnIntervalTicks: 60,
    rng_seed: 404,
    maxTicks: 45000,
  },
  {
    level_id: 'stage3_gauntlet',
    label: 'Stage 3 Gauntlet (12 Hard Waves)',
    stage: 3,
    orbit: UPSTREAM_ORBIT[3],
    blocks: UPSTREAM_STAGE3_BLOCKS,
    initialTower: null,
    money: 450,
    life: 40,
    totalWaves: 12,
    waveCounts: { a: 10, b: 8, c: 12 },
    hpScalePerWave: 0.75,
    spawnIntervalTicks: 32,
    rng_seed: 505,
    maxTicks: 50000,
  },
  {
    level_id: 'maze_blitz',
    label: 'Cross-Map Blitz (12 Fast Waves)',
    stage: 99,
    orbit: [
      [0, 5],
      [14, 5],
    ],
    blocks: [],
    initialTower: null,
    money: 400,
    life: 35,
    totalWaves: 12,
    waveCounts: { a: 8, b: 10, c: 14 },
    hpScalePerWave: 0.9,
    spawnIntervalTicks: 28,
    rng_seed: 606,
    maxTicks: 55000,
  },
];

export function getScenario(levelId) {
  const s = SCENARIOS.find((x) => x.level_id === levelId);
  if (!s) throw new Error(`Unknown scenario: ${levelId}`);
  return s;
}
