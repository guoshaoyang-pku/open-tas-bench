import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const upstreamGamePath = path.join(__dirname, "upstream", "src", "game.json");
const upstreamGame = JSON.parse(fs.readFileSync(upstreamGamePath, "utf8"));

export const UPSTREAM_BOARD = upstreamGame.board;
export const UPSTREAM_ROBOTS = upstreamGame.robots;
export const UPSTREAM_TARGET = upstreamGame.target;

export const ALT_BOARD_1 = [
  [[7,0],[7,1]], [[11,0],[11,1]],
  [[0,5],[1,5]], [[0,11],[1,11]],
  [[15,4],[16,4]], [[15,12],[16,12]],
  [[5,15],[5,16]], [[12,15],[12,16]],
  [[7,7],[9,7],[9,9],[7,9],[7,7]],
  [[3,3],[3,2],[4,2]],
  [[6,5],[5,5],[5,4]],
  [[12,3],[13,3],[13,4]],
  [[10,6],[11,6],[11,5]],
  [[3,10],[4,10],[4,11]],
  [[6,13],[6,12],[5,12]],
  [[11,11],[12,11],[12,10]],
  [[13,14],[14,14],[14,13]],
];

export const ALT_BOARD_2 = [
  [[4,0],[4,1]], [[10,0],[10,1]],
  [[0,6],[1,6]], [[0,13],[1,13]],
  [[15,5],[16,5]], [[15,10],[16,10]],
  [[6,15],[6,16]], [[11,15],[11,16]],
  [[7,7],[9,7],[9,9],[7,9],[7,7]],
  [[2,4],[3,4],[3,3]],
  [[5,2],[5,3],[6,3]],
  [[12,2],[13,2],[13,3]],
  [[14,6],[13,6],[13,7]],
  [[2,9],[2,10],[3,10]],
  [[5,11],[6,11],[6,12]],
  [[10,12],[10,11],[11,11]],
  [[13,13],[14,13],[14,12]],
  [[9,3],[10,3],[10,4]],
];

const ALT_ROBOTS_1 = [
  { x: 1, y: 1, colour: "red" },
  { x: 14, y: 1, colour: "blue" },
  { x: 1, y: 14, colour: "green" },
  { x: 14, y: 14, colour: "yellow" },
];

const ALT_ROBOTS_2 = [
  { x: 0, y: 0, colour: "red" },
  { x: 15, y: 0, colour: "blue" },
  { x: 0, y: 15, colour: "green" },
  { x: 15, y: 15, colour: "yellow" },
];

export const LEVELS = [
  {
    level_id: "rr_01_corner_4",
    board_name: "alt_board_2",
    difficulty: "easy",
    description: "4-move red target pocket on alt_board_2 (4 robots)",
    board: ALT_BOARD_2,
    robots: ALT_ROBOTS_2,
    target: { x: 2, y: 3, colour: "red" },
  },
  {
    level_id: "rr_02_quadrant_5",
    board_name: "alt_board_1",
    difficulty: "easy",
    description: "5-move red quadrant bank on alt_board_1 (4 robots)",
    board: ALT_BOARD_1,
    robots: ALT_ROBOTS_1,
    target: { x: 3, y: 2, colour: "red" },
  },
  {
    level_id: "rr_03_upstream_lwall_6",
    board_name: "upstream_src_game_json",
    difficulty: "medium",
    description: "6-move red L-wall stop on upstream default board (5 robots)",
    board: UPSTREAM_BOARD,
    robots: UPSTREAM_ROBOTS,
    target: { x: 4, y: 4, colour: "red" },
  },
  {
    level_id: "rr_04_crossboard_7",
    board_name: "alt_board_2",
    difficulty: "medium",
    description: "7-move yellow cross-board ricochet on alt_board_2 (4 robots)",
    board: ALT_BOARD_2,
    robots: ALT_ROBOTS_2,
    target: { x: 5, y: 11, colour: "yellow" },
  },
  {
    level_id: "rr_05_upstream_hub_7",
    board_name: "upstream_src_game_json",
    difficulty: "hard",
    description: "7-move yellow hub-pocket target on upstream default board (5 robots)",
    board: UPSTREAM_BOARD,
    robots: UPSTREAM_ROBOTS,
    target: { x: 5, y: 5, colour: "yellow" },
  },
  {
    level_id: "rr_06_upstream_default_8",
    board_name: "upstream_src_game_json",
    difficulty: "hard",
    description: "Exact upstream src/game.json default blue target (10,14), 5 robots",
    board: UPSTREAM_BOARD,
    robots: UPSTREAM_ROBOTS,
    target: UPSTREAM_TARGET,
  },
  {
    level_id: "rr_07_deep_ricochet_9",
    board_name: "alt_board_2",
    difficulty: "very_hard",
    description: "9-move red multi-bank ricochet on alt_board_2 (4 robots)",
    board: ALT_BOARD_2,
    robots: ALT_ROBOTS_2,
    target: { x: 10, y: 11, colour: "red" },
  },
  {
    level_id: "rr_08_vault_bank_9",
    board_name: "alt_board_2",
    difficulty: "very_hard",
    description: "9-move blue vault-bank target on alt_board_2 (4 robots)",
    board: ALT_BOARD_2,
    robots: ALT_ROBOTS_2,
    target: { x: 9, y: 3, colour: "blue" },
  },
];
