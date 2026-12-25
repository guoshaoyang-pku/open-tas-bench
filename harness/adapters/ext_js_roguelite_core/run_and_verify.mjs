import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  ENGINE_VERSION,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  UPSTREAM_REPO,
  createDemoData,
  runReplay,
  starterForSeed,
} from "./adapter.mjs";
import { solveBaselineGreedy, solveTasBeam } from "./solver.mjs";

const SEEDS = [42, 99, 101, 512, 1337, 2026];
const BEAM_WIDTH = 48;
const OUT_DIR = path.resolve(process.argv[2] ?? "./runs_out");
fs.mkdirSync(OUT_DIR, { recursive: true });

const data = createDemoData();
const verifiedAt = new Date().toISOString();
const results = [];

function verifyAndEmit(agentId, seed, starterSpeciesId, actions, solveMs, notes) {
  const r1 = runReplay(seed, actions, { data, starterSpeciesId, mode: "normal" });
  const r2 = runReplay(seed, actions, { data, starterSpeciesId, mode: "normal" });

  const match =
    r1.determinismHash === r2.determinismHash &&
    r1.actionsSha256 === r2.actionsSha256 &&
    r1.stateSha256 === r2.stateSha256 &&
    r1.finalScore === r2.finalScore &&
    r1.framesOrMoves === r2.framesOrMoves;

  if (!match) {
    throw new Error(`Determinism mismatch for ${agentId} seed=${seed}`);
  }

  const filename = `${GAME_ID}_${agentId}_seed${seed}.json`;
  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: r1.finalScore,
    frames_or_moves: r1.framesOrMoves,
    metric_label: "run_score",
    higher_is_better: true,
    determinism_hash: r1.determinismHash,
    agent_id: agentId,
    verified_at: verifiedAt,
    verified_double_run: true,
    solved: r1.solved,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      engine_version: ENGINE_VERSION,
      license: "MIT",
      mode: "normal",
      starter_species_id: starterSpeciesId,
      outcome: r1.outcome,
      map_reached: r1.mapReached,
      battles_won: r1.battlesWon,
      digivolutions: r1.digivolutions,
      total_battle_rounds: r1.totalBattleRounds,
      team_size: r1.teamSize,
      alive_count: r1.aliveCount,
      hp: r1.hp,
      max_hp: r1.maxHp,
      hp_ratio: r1.hpRatio,
      sum_levels: r1.sumLevels,
      final_levels: r1.finalLevels,
      final_species_ids: r1.finalSpeciesIds,
      actions_sha256: r1.actionsSha256,
      state_sha256: r1.stateSha256,
      solve_ms: solveMs,
      double_run_match: true,
      beam_width: agentId.startsWith("tas_") ? BEAM_WIDTH : undefined,
      score_formula: "victory?5000:0 + (map-1)*1000 + battlesWon*250 + sumLevels*15 + round(hpRatio*500) + teamSize*50",
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(payload, null, 2) + "\n");

  const row = {
    filename,
    agent_id: agentId,
    seed,
    starter_species_id: starterSpeciesId,
    solved: r1.solved,
    outcome: r1.outcome,
    final_score: r1.finalScore,
    frames_or_moves: r1.framesOrMoves,
    map_reached: r1.mapReached,
    battles_won: r1.battlesWon,
    digivolutions: r1.digivolutions,
    team_size: r1.teamSize,
    alive_count: r1.aliveCount,
    hp_ratio: r1.hpRatio,
    sum_levels: r1.sumLevels,
    solve_ms: solveMs,
    determinism_hash: r1.determinismHash,
    actions_sha256: r1.actionsSha256,
    state_sha256: r1.stateSha256,
    verified_double_run: true,
  };
  results.push(row);
  console.log(
    `[${agentId}] seed=${seed} starter=${starterSpeciesId} ${r1.outcome} map=${r1.mapReached} wins=${r1.battlesWon} score=${r1.finalScore} moves=${r1.framesOrMoves} hp=${r1.hpRatio} (${solveMs}ms) OK`,
  );
}

for (const seed of SEEDS) {
  const starter = starterForSeed(seed);

  const t0 = Date.now();
  const baseActs = solveBaselineGreedy(seed, data, starter);
  const t1 = Date.now();
  verifyAndEmit(
    "baseline_upstream_greedy",
    seed,
    starter,
    baseActs,
    t1 - t0,
    "Exact upstream src/sim/simulateRun.ts greedy policy (no team reordering, default equip/digivolve).",
  );

  const t2 = Date.now();
  const tasActs = solveTasBeam(seed, data, starter, BEAM_WIDTH);
  const t3 = Date.now();
  verifyAndEmit(
    "tas_beam48_combat_opt",
    seed,
    starter,
    tasActs,
    t3 - t2,
    `Deterministic DAG beam search (width=${BEAM_WIDTH}) with exact pre-combat team reordering, item assignment, and recruit/trade/digivolve optimization.`,
  );
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  engine_version: ENGINE_VERSION,
  level_id: LEVEL_ID,
  verified_at: verifiedAt,
  seeds: SEEDS,
  total_runs: results.length,
  double_run_verified: results.filter((r) => r.verified_double_run).length,
  baseline_wins: results.filter((r) => r.agent_id === "baseline_upstream_greedy" && r.solved).length,
  tas_wins: results.filter((r) => r.agent_id === "tas_beam48_combat_opt" && r.solved).length,
  runs: results,
};

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(
  `DONE: ${summary.total_runs} runs, ${summary.double_run_verified}/${summary.total_runs} double-run verified, baseline=${summary.baseline_wins}/${SEEDS.length}, tas=${summary.tas_wins}/${SEEDS.length}`,
);
