import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  COMMIT_SHA,
  TICK_RATE_HZ,
  DEFAULT_MAX_TICKS,
  replayActions,
} from "./adapter.mjs";
import { solveBaseline, solveTas } from "./solver.mjs";

const OUT_DIR = "/tmp/open-tas-bench/submissions/runs";
fs.mkdirSync(OUT_DIR, { recursive: true });

function runAndVerify(seed, tier, agentId, solverFn) {
  const t0 = performance.now();
  const { actions } = solverFn(seed, DEFAULT_MAX_TICKS);
  const solveElapsedSec = Number(((performance.now() - t0) / 1000).toFixed(3));

  const r1 = replayActions(seed, actions);
  const r2 = replayActions(seed, actions);
  const verified =
    r1.determinism_hash === r2.determinism_hash &&
    r1.actions_sha256 === r2.actions_sha256 &&
    r1.summary.score === r2.summary.score &&
    r1.summary.ticks === r2.summary.ticks;

  if (!verified) {
    throw new Error(`Double-run verification FAILED for ${agentId} seed=${seed}`);
  }

  const s = r1.summary;
  const levelId = "arcade_120hz_90s";
  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: s.score,
    frames_or_moves: s.ticks,
    metric_label: "Score (higher is better; 3-ball game, 90s cap at 120Hz)",
    higher_is_better: true,
    determinism_hash: r1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `score=${s.score}, balls_lost=${s.balls_lost}, drains=${s.drains}, ticks=${s.ticks}, bumpers=${s.bumper_hits}, slings=${s.sling_hits}, targets=${s.target_hits}, drop_targets=${s.drop_target_hits}, bank_completes=${s.drop_target_bank_completes}, hyperspace=${s.hyperspace_uses}, flipper_hits=${s.flipper_hits}, end_reason=${s.end_reason}`,
    extra: {
      agent_tier: tier,
      end_reason: s.end_reason,
      balls_lost: s.balls_lost,
      drains: s.drains,
      balls_remaining: s.balls_remaining,
      extra_ball_earned: s.extra_ball_earned,
      bumper_hits: s.bumper_hits,
      sling_hits: s.sling_hits,
      target_hits: s.target_hits,
      drop_target_hits: s.drop_target_hits,
      drop_target_bank_completes: s.drop_target_bank_completes,
      hyperspace_uses: s.hyperspace_uses,
      flipper_hits: s.flipper_hits,
      kickback_uses: s.kickback_uses,
      max_ball_speed: s.max_ball_speed,
      actions_sha256: r1.actions_sha256,
      solve_elapsed_sec: solveElapsedSec,
    },
  };

  const outPath = path.join(OUT_DIR, `${GAME_ID}_${agentId}_seed${seed}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record));
  console.log(
    JSON.stringify({
      file: path.basename(outPath),
      agent_id: agentId,
      seed,
      score: s.score,
      balls_lost: s.balls_lost,
      drains: s.drains,
      ticks: s.ticks,
      bumper_hits: s.bumper_hits,
      drop_target_hits: s.drop_target_hits,
      bank_completes: s.drop_target_bank_completes,
      hyperspace_uses: s.hyperspace_uses,
      flipper_hits: s.flipper_hits,
      end_reason: s.end_reason,
      verified_double_run: true,
      determinism_hash: r1.determinism_hash,
      actions_sha256: r1.actions_sha256,
      solve_elapsed_sec: solveElapsedSec,
    })
  );
  return record;
}

const results = [];
for (const seed of [42, 99]) {
  results.push(runAndVerify(seed, "baseline", "baseline_plunger_reactive", solveBaseline));
  results.push(runAndVerify(seed, "tas", "tas_beam_flipper_plunger", solveTas));
}
