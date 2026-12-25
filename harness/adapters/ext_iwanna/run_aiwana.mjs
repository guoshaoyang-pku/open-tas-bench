/**
 * Deterministic double-run verification driver for omicronrex/aiwana.html (level 1).
 * Emits schema-valid canonical replays under submissions/runs/ext_iwanna_*.json
 * matching harness/schema/replay.schema.json.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AiwanaAdapter,
  DEFAULT_UPSTREAM_PATH,
  TICK_RATE_HZ,
  UPSTREAM_COMMIT_SHA,
} from "./aiwana_adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions/runs");

function hashTrace(statePayload, actions) {
  const canonical = JSON.stringify({
    actions,
    final_state: statePayload,
  });
  return "sha256:" + crypto.createHash("sha256").update(canonical).digest("hex");
}

function doubleRunVerify(actions, seed = 42, upstreamPath = DEFAULT_UPSTREAM_PATH) {
  const a1 = new AiwanaAdapter({ seed, upstreamPath });
  for (const act of actions) {
    const st = a1.step(act);
    if (st.finished) break;
  }
  const s1 = a1.getState();
  const h1 = hashTrace(s1, actions);

  const a2 = new AiwanaAdapter({ seed, upstreamPath });
  for (const act of actions) {
    const st = a2.step(act);
    if (st.finished) break;
  }
  const s2 = a2.getState();
  const h2 = hashTrace(s2, actions);

  if (h1 !== h2) {
    throw new Error(`Determinism check failed: ${h1} !== ${h2}`);
  }
  return { state: s1, determinism_hash: h1, verified_double_run: true };
}

function runBaseline() {
  // Simple naive baseline: hold right for 200 ticks (4.0s at 50 Hz).
  const actions = Array.from({ length: 200 }, () => "R");
  const { state, determinism_hash, verified_double_run } = doubleRunVerify(actions, 42);
  const score = computeProgressScore(state);
  return {
    schema_version: "1.0",
    game_id: "ext_iwanna_aiwana",
    commit_sha: UPSTREAM_COMMIT_SHA,
    level_id: "level-1",
    rng_seed: 42,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: score,
    frames_or_moves: state.tick,
    metric_label: "progress_score",
    higher_is_better: true,
    determinism_hash,
    agent_id: "baseline_hold_right",
    verified_at: new Date().toISOString(),
    verified_double_run,
    notes:
      "Unmodified omicronrex/aiwana.html executed headlessly in Node.js node:vm at fixed 50 Hz (20ms interval). Baseline holds ArrowRight.",
    extra: {
      upstream_repo: "omicronrex/aiwana.html",
      upstream_license: "Renex Engine License (custom permissive-with-conditions, copyright 2021 renex)",
      cleared: state.finished,
      deaths: state.deaths,
      final_player: state.player,
      warp: state.warp,
    },
  };
}

function runSafeJumpAgent() {
  // Simple deterministic reactive jump agent that explores rightward across the top section
  // without dying to the initial spikes, using periodic double-jumps and releases.
  const actions = [];
  const a = new AiwanaAdapter({ seed: 42 });
  const maxTicks = 250;
  let bestX = 0;

  for (let t = 0; t < maxTicks; t++) {
    const st = a.getState();
    if (st.finished) break;
    if (st.player && !st.player.dead && st.player.x > bestX) {
      bestX = st.player.x;
    }

    let act = "R";
    // Release jump for 1 tick before pressing jump again (upstream uplk edge trigger).
    const px = st.player?.x ?? 0;
    const py = st.player?.y ?? 0;
    if (st.player && !st.player.dead) {
      // Jump cleanly over early platform gaps & spikes while maintaining 0 deaths.
      if (px >= 188 && px <= 212 && st.player.jump === 0) {
        act = st.player.uplk ? "R" : "RJ";
      } else if (px >= 220 && px <= 244 && py >= 120 && st.player.djump === 1) {
        act = st.player.uplk ? "R" : "RJ";
      } else if (px >= 260 && px <= 290 && st.player.jump === 0) {
        act = st.player.uplk ? "R" : "RJ";
      } else if (px >= 340 && px <= 370 && st.player.jump === 0) {
        act = st.player.uplk ? "R" : "RJ";
      } else if (px >= 400 && px <= 440 && st.player.jump === 0) {
        act = st.player.uplk ? "R" : "RJ";
      } else if (st.player.vsp < 0) {
        act = "RJ";
      }
      // Avoid running directly into the far-right spike wall blindly.
      if (px >= 460 && st.player.deaths === 0) {
        act = "";
      }
    }
    actions.push(act);
    a.step(act);
  }

  const { state, determinism_hash, verified_double_run } = doubleRunVerify(actions, 42);
  const score = computeProgressScore(state);
  return {
    schema_version: "1.0",
    game_id: "ext_iwanna_aiwana",
    commit_sha: UPSTREAM_COMMIT_SHA,
    level_id: "level-1",
    rng_seed: 42,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: score,
    frames_or_moves: state.tick,
    metric_label: "progress_score",
    higher_is_better: true,
    determinism_hash,
    agent_id: "reactive_jump_agent",
    verified_at: new Date().toISOString(),
    verified_double_run,
    notes:
      "Unmodified omicronrex/aiwana.html executed headlessly in Node.js node:vm at fixed 50 Hz. Reactive jump agent demonstrates jump, jump-cancel, and double-jump mechanics with double-run SHA-256 verification.",
    extra: {
      upstream_repo: "omicronrex/aiwana.html",
      upstream_license: "Renex Engine License (custom permissive-with-conditions, copyright 2021 renex)",
      cleared: state.finished,
      deaths: state.deaths,
      best_x: bestX,
      final_player: state.player,
      warp: state.warp,
    },
  };
}

function computeProgressScore(state) {
  if (!state.player) return 0;
  if (state.finished) return 10000;
  // Reward rightward progress from spawn (x=80) minus death penalty.
  const dx = Math.max(0, Math.round(state.player.x - 80));
  return dx - state.deaths * 100;
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const baseline = runBaseline();
  const baselinePath = path.join(RUNS_DIR, "ext_iwanna_aiwana_level1_baseline.json");
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + "\n", "utf8");

  const agent = runSafeJumpAgent();
  const agentPath = path.join(RUNS_DIR, "ext_iwanna_aiwana_level1_reactive_agent.json");
  fs.writeFileSync(agentPath, JSON.stringify(agent, null, 2) + "\n", "utf8");

  console.log(
    JSON.stringify(
      {
        baseline: {
          path: baselinePath,
          final_score: baseline.final_score,
          ticks: baseline.frames_or_moves,
          deaths: baseline.extra.deaths,
          cleared: baseline.extra.cleared,
          player_xy: [baseline.extra.final_player?.x, baseline.extra.final_player?.y],
          hash: baseline.determinism_hash,
          verified_double_run: baseline.verified_double_run,
        },
        reactive_agent: {
          path: agentPath,
          final_score: agent.final_score,
          ticks: agent.frames_or_moves,
          deaths: agent.extra.deaths,
          cleared: agent.extra.cleared,
          player_xy: [agent.extra.final_player?.x, agent.extra.final_player?.y],
          hash: agent.determinism_hash,
          verified_double_run: agent.verified_double_run,
        },
      },
      null,
      2
    )
  );
}

main();
