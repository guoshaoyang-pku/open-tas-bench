import { ALIEN_COUNT, COLS, ROWS } from "./upstream/src/logic/constants.ts";
import { freshBunkers } from "./upstream/src/logic/bunkers.ts";
import { waveStartY } from "./upstream/src/logic/formation.ts";
import { createInitialState } from "./upstream/src/logic/game.ts";

function emptyBunkers() {
  return freshBunkers().map((rows) => rows.map(() => 0));
}

function erodeRows(bunkers, topRowsToZero = 0, bottomRowsToZero = 0) {
  return bunkers.map((rows) =>
    rows.map((mask, r) => {
      if (r < topRowsToZero) return 0;
      if (r >= rows.length - bottomRowsToZero) return 0;
      return mask;
    })
  );
}

function centerOpenBunkers() {
  const b = freshBunkers();
  b[1] = b[1].map(() => 0);
  b[2] = b[2].map(() => 0);
  return b;
}

function thinnedFormation(keepRows = [1, 2, 3, 4], keepCols = [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
  const alive = Array(ALIEN_COUNT).fill(false);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (keepRows.includes(r) && keepCols.includes(c)) {
        alive[r * COLS + c] = true;
      }
    }
  }
  return alive;
}

export const SCENARIOS = [
  {
    level_id: "w1_classic_open",
    title: "Wave 1 Classic Open",
    seed: 202601,
    wave: 1,
    max_ticks: 6000,
    buildState: () =>
      createInitialState({
        seed: 202601,
        wave: 1,
        status: "running",
        lives: 3,
      }),
  },
  {
    level_id: "w2_faster_start",
    title: "Wave 2 Faster March",
    seed: 202602,
    wave: 2,
    max_ticks: 6000,
    buildState: () =>
      createInitialState({
        seed: 202602,
        wave: 2,
        status: "running",
        lives: 3,
      }),
  },
  {
    level_id: "w3_no_bunkers_duel",
    title: "Wave 3 No Bunkers Duel",
    seed: 202603,
    wave: 3,
    max_ticks: 6000,
    buildState: () =>
      createInitialState({
        seed: 202603,
        wave: 3,
        status: "running",
        lives: 3,
        bunkers: emptyBunkers(),
      }),
  },
  {
    level_id: "w4_eroded_bunkers",
    title: "Wave 4 Eroded Bunkers",
    seed: 202604,
    wave: 4,
    max_ticks: 6000,
    buildState: () =>
      createInitialState({
        seed: 202604,
        wave: 4,
        status: "running",
        lives: 3,
        bunkers: erodeRows(freshBunkers(), 5, 3),
      }),
  },
  {
    level_id: "w5_one_life_clutch",
    title: "Wave 5 One-Life Clutch",
    seed: 202605,
    wave: 5,
    max_ticks: 6000,
    buildState: () =>
      createInitialState({
        seed: 202605,
        wave: 5,
        status: "running",
        lives: 1,
      }),
  },
  {
    level_id: "w6_fast_bomb_gauntlet",
    title: "Wave 6 Fast-Bomb Gauntlet",
    seed: 202606,
    wave: 6,
    max_ticks: 5000,
    buildState: () =>
      createInitialState({
        seed: 202606,
        wave: 6,
        status: "running",
        lives: 2,
        alive: thinnedFormation([1, 2, 3], [0, 1, 2, 3, 5, 7, 8, 9]),
        bunkers: erodeRows(freshBunkers(), 6, 4),
      }),
  },
  {
    level_id: "w7_high_drop_edge",
    title: "Wave 7 Low-Altitude Drop",
    seed: 202607,
    wave: 7,
    max_ticks: 5500,
    buildState: () =>
      createInitialState({
        seed: 202607,
        wave: 7,
        status: "running",
        lives: 3,
        fy: waveStartY(7) + 24,
      }),
  },
  {
    level_id: "w8_deep_invasion_rush",
    title: "Wave 8 Open-Center Rush",
    seed: 202608,
    wave: 8,
    max_ticks: 5500,
    buildState: () =>
      createInitialState({
        seed: 202608,
        wave: 8,
        status: "running",
        lives: 2,
        bunkers: centerOpenBunkers(),
      }),
  },
];
