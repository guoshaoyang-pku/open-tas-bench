import { DIFFICULTY } from './vendor/constants.js';

export const UPSTREAM_REPO = 'Amey-Thakur/MINESWEEPER';
export const UPSTREAM_URL = 'https://github.com/Amey-Thakur/MINESWEEPER';
export const COMMIT_SHA = '90d62991929cc4d36c1ef09d254fdcad189f76ba';
export const LICENSE = 'MIT';
export const GAME_ID = 'ext_js_amey_minesweeper';

export const SCENARIOS = [
  {
    id: 'beginner_s101',
    tier: 'beginner',
    rows: DIFFICULTY.BEGINNER.rows,
    cols: DIFFICULTY.BEGINNER.cols,
    mines: DIFFICULTY.BEGINNER.mines,
    seed: 101,
    firstClick: [4, 4],
  },
  {
    id: 'beginner_s202',
    tier: 'beginner',
    rows: DIFFICULTY.BEGINNER.rows,
    cols: DIFFICULTY.BEGINNER.cols,
    mines: DIFFICULTY.BEGINNER.mines,
    seed: 202,
    firstClick: [2, 2],
  },
  {
    id: 'custom_dense_s606',
    tier: 'custom_dense',
    rows: 12,
    cols: 12,
    mines: 30,
    seed: 606,
    firstClick: [6, 6],
  },
  {
    id: 'intermediate_s303',
    tier: 'intermediate',
    rows: DIFFICULTY.INTERMEDIATE.rows,
    cols: DIFFICULTY.INTERMEDIATE.cols,
    mines: DIFFICULTY.INTERMEDIATE.mines,
    seed: 303,
    firstClick: [8, 8],
  },
  {
    id: 'intermediate_s404',
    tier: 'intermediate',
    rows: DIFFICULTY.INTERMEDIATE.rows,
    cols: DIFFICULTY.INTERMEDIATE.cols,
    mines: DIFFICULTY.INTERMEDIATE.mines,
    seed: 404,
    firstClick: [3, 3],
  },
  {
    id: 'intermediate_s505',
    tier: 'intermediate',
    rows: DIFFICULTY.INTERMEDIATE.rows,
    cols: DIFFICULTY.INTERMEDIATE.cols,
    mines: DIFFICULTY.INTERMEDIATE.mines,
    seed: 505,
    firstClick: [12, 4],
  },
  {
    id: 'expert_s707',
    tier: 'expert',
    rows: DIFFICULTY.EXPERT.rows,
    cols: DIFFICULTY.EXPERT.cols,
    mines: DIFFICULTY.EXPERT.mines,
    seed: 707,
    firstClick: [8, 15],
  },
  {
    id: 'expert_s808',
    tier: 'expert',
    rows: DIFFICULTY.EXPERT.rows,
    cols: DIFFICULTY.EXPERT.cols,
    mines: DIFFICULTY.EXPERT.mines,
    seed: 808,
    firstClick: [4, 7],
  },
];
