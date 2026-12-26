export const UPSTREAM_REPO = "https://github.com/gcangussu/ladrilho";
export const UPSTREAM_COMMIT_SHA = "4469b797747ab225ad43754c813823fd7e40a253";
export const UPSTREAM_LICENSE = "MIT";
export const GAME_ID = "ext_ts_ladrilho";

export const SCENARIOS = [
  {
    level_id: "ladrilho_azul_seed_101",
    rng_seed: 101,
    description: "Opening draw 101: standard 2-player Azul vs fixed balanced opponent.",
  },
  {
    level_id: "ladrilho_azul_seed_202",
    rng_seed: 202,
    description: "Opening draw 202: standard 2-player Azul vs fixed balanced opponent.",
  },
  {
    level_id: "ladrilho_azul_seed_307",
    rng_seed: 307,
    description: "Opening draw 307: standard 2-player Azul vs fixed balanced opponent.",
  },
  {
    level_id: "ladrilho_azul_seed_419",
    rng_seed: 419,
    description: "Opening draw 419: standard 2-player Azul vs fixed balanced opponent.",
  },
  {
    level_id: "ladrilho_azul_seed_523",
    rng_seed: 523,
    description: "Opening draw 523: standard 2-player Azul vs fixed balanced opponent.",
  },
  {
    level_id: "ladrilho_azul_seed_641",
    rng_seed: 641,
    description: "Opening draw 641: standard 2-player Azul vs fixed balanced opponent.",
  },
  {
    level_id: "ladrilho_azul_seed_757",
    rng_seed: 757,
    description: "Opening draw 757: standard 2-player Azul vs fixed balanced opponent.",
  },
  {
    level_id: "ladrilho_azul_seed_883",
    rng_seed: 883,
    description: "Opening draw 883: standard 2-player Azul vs fixed balanced opponent.",
  },
];

export const POLICIES = [
  {
    agent_id: "baseline_greedy_v1",
    tier: "baseline",
    description: "Greedy immediate placement maximizing tiles placed into pattern lines and immediate placement value.",
  },
  {
    agent_id: "tas_lookahead_bonus_v1",
    tier: "tas",
    description: "Speculative wall/round lookahead minimizing floor penalties, tracking 1-ply opponent reply, and optimizing row/column/color bonuses.",
  },
];
