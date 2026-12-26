import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  GAME_ID,
  COMMIT_SHA,
  LEVEL_ID,
  TICK_RATE_HZ,
  INITIAL_INVADERS,
  METRIC_LABEL,
  createEnv,
  replayActions,
} from './adapter.mjs';
import { createBaselineAgent, createTasSolverAgent } from './solver.mjs';

const SEEDS = [1, 2, 3, 7, 13, 42, 99, 1337];

const OUTPUT_DIR = process.env.OUT_DIR || '/dev/shm/holmberd_invaders/runs';
const SUMMARY_PATH = process.env.SUMMARY_PATH || '/dev/shm/holmberd_invaders/summary.json';
const BUNDLE_PATH = process.env.BUNDLE_PATH || '/dev/shm/holmberd_invaders/game.bundle.js';

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function sha256Str(s) {
  return `sha256:${crypto.createHash('sha256').update(s).digest('hex')}`;
}

function runAgent(seed, agentFactory) {
  const agent = agentFactory();
  const t0 = Date.now();
  const env = createEnv(seed, { bundlePath: BUNDLE_PATH });
  const actions = [];
  let snap = env.getSnapshot();

  for (let i = 0; i < agent.maxTicks; i++) {
    const action = agent.selectAction(snap);
    actions.push(action);
    snap = env.step(action);
    if (snap.done) break;
  }

  const solveElapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));
  const hash1 = env.getDeterminismHash();

  // Independent double-run replay verification from fresh vm context
  const v1 = replayActions(seed, actions, { bundlePath: BUNDLE_PATH });
  const v2 = replayActions(seed, actions, { bundlePath: BUNDLE_PATH });

  const verified =
    v1.determinismHash === hash1 &&
    v2.determinismHash === hash1 &&
    v1.snap.kills === snap.kills &&
    v2.snap.kills === snap.kills &&
    v1.snap.win === snap.win &&
    v2.snap.win === snap.win &&
    v1.framesUsed === actions.length &&
    v2.framesUsed === actions.length;

  if (!verified) {
    throw new Error(
      `Double-run verification FAILED for ${agent.agentId} seed=${seed}: ` +
      `hash1=${hash1} v1=${v1.determinismHash} v2=${v2.determinismHash} ` +
      `kills=${snap.kills}/${v1.snap.kills}/${v2.snap.kills}`
    );
  }

  const solved = Boolean(snap.win && snap.invadersRemaining === 0);
  const endReason = snap.win ? 'wave_cleared' : snap.lost ? 'game_over' : 'timeout';
  const actionsSha = sha256Str(actions.join(','));

  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: snap.kills,
    frames_or_moves: actions.length,
    metric_label: METRIC_LABEL,
    higher_is_better: true,
    solved,
    determinism_hash: hash1,
    agent_id: agent.agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `kills=${snap.kills}/${INITIAL_INVADERS}, lives=${snap.lives}, deaths=${snap.deaths}, shots=${snap.shotsFired}, blocks=${snap.blocksRemaining}, end_reason=${endReason}`,
    extra: {
      agent_tier: agent.agentTier,
      agent_strategy: agent.label,
      solved,
      end_reason: endReason,
      kills: snap.kills,
      invaders_remaining: snap.invadersRemaining,
      lives_remaining: snap.lives,
      deaths: snap.deaths,
      shots_fired: snap.shotsFired,
      blocks_remaining: snap.blocksRemaining,
      actions_sha256: actionsSha,
      solve_elapsed_sec: solveElapsedSec,
    },
  };

  const outFile = path.join(OUTPUT_DIR, `${GAME_ID}_${agent.agentId}_seed${seed}.json`);
  fs.writeFileSync(outFile, JSON.stringify(record) + '\n');

  return {
    file: path.basename(outFile),
    agent_id: agent.agentId,
    seed,
    solved,
    kills: snap.kills,
    frames: actions.length,
    lives: snap.lives,
    deaths: snap.deaths,
    shots: snap.shotsFired,
    end_reason: endReason,
    determinism_hash: hash1,
    verified_double_run: true,
    solve_elapsed_sec: solveElapsedSec,
  };
}

const results = [];
for (const seed of SEEDS) {
  for (const factory of [createBaselineAgent, createTasSolverAgent]) {
    const res = runAgent(seed, factory);
    results.push(res);
    console.log(
      `${res.agent_id.padEnd(11)} seed=${String(res.seed).padEnd(4)} ` +
      `solved=${String(res.solved).padEnd(5)} kills=${String(res.kills).padStart(2)}/60 ` +
      `frames=${String(res.frames).padStart(4)} lives=${res.lives} deaths=${res.deaths} ` +
      `shots=${String(res.shots).padStart(3)} end=${res.end_reason} hash=${res.determinism_hash.slice(0, 19)}... ` +
      `(${res.solve_elapsed_sec}s)`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  total_runs: results.length,
  baseline_solved: results.filter((r) => r.agent_id === 'baseline' && r.solved).length,
  tas_solved: results.filter((r) => r.agent_id === 'tas_solver' && r.solved).length,
  all_verified_double_run: results.every((r) => r.verified_double_run),
  results,
};

fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + '\n');
console.log(
  `\nSUMMARY: total=${summary.total_runs} baseline_solved=${summary.baseline_solved}/8 ` +
  `tas_solved=${summary.tas_solved}/8 all_verified=${summary.all_verified_double_run}`
);
