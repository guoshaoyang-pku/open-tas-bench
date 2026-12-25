import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  UPSTREAM_REPO,
  UPSTREAM_LICENSE,
  COMMIT_SHA,
  TICK_RATE_HZ,
  SCENARIOS,
  replayEpisode,
} from "./adapter.mjs";
import { solveBaselineFirstCardGreedy, solveTasBeamPlanner } from "./solver.mjs";

const OUT_RUNS = path.resolve("./runs");
fs.mkdirSync(OUT_RUNS, { recursive: true });

const AGENTS = [
  {
    agent_id: "baseline_first_card_greedy",
    solve: solveBaselineFirstCardGreedy,
    desc: "Greedy baseline: plays the first affordable card in hand targeting the first living enemy each turn until out of energy or stunned.",
  },
  {
    agent_id: "tas_beam_planner",
    solve: cfg => solveTasBeamPlanner(cfg, { beamWidth: 48, maxIntraExpand: 140 }),
    desc: "Turn-level beam search (width=48, intra-turn DFS cap=140) optimizing victory, remaining HP, and minimum turns via exact forward replay.",
  },
];

const results = [];
const nowIso = new Date().toISOString();

for (const sc of SCENARIOS) {
  for (const agent of AGENTS) {
    const t0 = Date.now();
    const actions = agent.solve(sc);
    const elapsedMs = Date.now() - t0;

    // Double-run determinism verification
    const run1 = replayEpisode(sc, actions);
    const run2 = replayEpisode(sc, actions);
    const verified =
      run1.detHash === run2.detHash &&
      run1.actionsSha === run2.actionsSha &&
      run1.stateSha === run2.stateSha &&
      run1.finalScore === run2.finalScore;

    if (!verified) {
      throw new Error(`Determinism mismatch for ${agent.agent_id} ${sc.level_id} seed=${sc.rng_seed}`);
    }

    const filename = `${GAME_ID}_${agent.agent_id}_${sc.level_id}_seed${sc.rng_seed}.json`;
    const replayObj = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: sc.level_id,
      rng_seed: sc.rng_seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions,
      final_score: run1.finalScore,
      frames_or_moves: actions.length,
      metric_label: "combat_score (win=+10000 + 100*hero_hp - 150*turns; loss=-20*enemy_hp + 5*hero_hp; higher is better)",
      higher_is_better: true,
      determinism_hash: run1.detHash,
      actions_sha256: run1.actionsSha,
      state_sha256: run1.stateSha,
      agent_id: agent.agent_id,
      verified_at: nowIso,
      verified_double_run: true,
      notes: `MIT Ariless/roguelike-engine (c2591c3b1c); unmodified src/ TypeScript core transformed to zero-dep ESM via Node v22 stripTypeScriptTypes (mode: transform); Mulberry32 PRNG seeded per run. ${agent.desc}`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
        hero_class: sc.heroClass,
        enemy_type: sc.enemyType,
        outcome: run1.log.outcome,
        winner: run1.state.winner ?? null,
        solved: run1.state.isOver && run1.state.winner === "hero",
        turns: run1.state.turn,
        hero_hp_final: run1.state.hero.hp,
        hero_max_hp: run1.state.hero.maxHp,
        hero_state_final: run1.state.hero.state,
        enemies_final: run1.state.enemies.map(e => ({
          id: e.id,
          enemyType: e.enemyType,
          hp: e.hp,
          maxHp: e.maxHp,
          state: e.state,
        })),
        event_count: run1.log.events.length,
        elapsed_ms: elapsedMs,
        actions_sha256: run1.actionsSha,
        state_sha256: run1.stateSha,
        determinism_hash: run1.detHash,
        verified_double_run: true,
      },
    };

    fs.writeFileSync(path.join(OUT_RUNS, filename), JSON.stringify(replayObj, null, 2) + "\n", "utf8");
    results.push({
      filename,
      agent_id: agent.agent_id,
      level_id: sc.level_id,
      rng_seed: sc.rng_seed,
      winner: run1.state.winner ?? "cap",
      outcome: run1.log.outcome,
      turns: run1.state.turn,
      hero_hp: run1.state.hero.hp,
      hero_max_hp: run1.state.hero.maxHp,
      frames_or_moves: actions.length,
      final_score: run1.finalScore,
      determinism_hash: run1.detHash,
      actions_sha256: run1.actionsSha,
      state_sha256: run1.stateSha,
      verified_double_run: true,
      elapsed_ms: elapsedMs,
    });
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  upstream_license: UPSTREAM_LICENSE,
  commit_sha: COMMIT_SHA,
  verified_at: nowIso,
  total_runs: results.length,
  all_double_run_verified: results.every(r => r.verified_double_run),
  results,
};
fs.writeFileSync("./summary.json", JSON.stringify(summary, null, 2) + "\n", "utf8");

console.log(`Generated and double-run verified ${results.length} replays:`);
for (const r of results) {
  console.log(
    `${r.agent_id.padEnd(28)} | ${r.level_id.padEnd(24)} | seed=${String(r.rng_seed).padEnd(4)} | ${r.winner.padEnd(7)} | t=${String(r.turns).padEnd(2)} | hp=${String(r.hero_hp).padEnd(2)}/${r.hero_max_hp} | moves=${String(r.frames_or_moves).padEnd(2)} | score=${String(r.final_score).padEnd(6)} | ${r.determinism_hash.slice(0, 18)}...`
  );
}
