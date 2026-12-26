// Deterministic solver configurations for ext_js_xiangqi
import { AlphaBetaEngine, NegaScoutTTHHEngine } from "./engine.mjs";

export const DEFAULT_SEED = 20260501;
export const OPPONENT_ID = "opp_alphabeta_d2";

export function makeOpponent() {
  return new AlphaBetaEngine(2);
}

export const AGENTS = [
  {
    id: "baseline_greedy_d1",
    tier: "baseline",
    depth: 1,
    description: "Greedy depth-1 AlphaBeta using upstream SimpleEvaluator",
    create: () => new AlphaBetaEngine(1),
  },
  {
    id: "tas_negascout_tt_hh_d3",
    tier: "tas",
    depth: 3,
    description: "Depth-3 NegaScout with seeded Zobrist TT, History Heuristic, and MVV-LVA ordering",
    create: (seed) => new NegaScoutTTHHEngine(3, seed, 18),
  },
];
