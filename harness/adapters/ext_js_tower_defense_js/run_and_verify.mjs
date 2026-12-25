import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { replayActions, FRAMERATE } from './engine.mjs';
import { SCENARIOS } from './scenarios.mjs';
import { solveBaseline, solveTasMaze } from './solver.mjs';

const GAME_ID = 'ext_js_tower_defense_js';
const COMMIT_SHA = 'b70ccbbb618a46b796d2a89ea92c4e1e4c28b0c0';
const UPSTREAM_REPO = 'https://github.com/noiron/tower-defense-js';

const outDir = process.argv[2] || path.resolve('./out_runs');
fs.mkdirSync(outDir, { recursive: true });

function sha256Json(obj) {
  return `sha256:${crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex')}`;
}

function makeDeterminismHash(scenario, actions, stateSha) {
  const payload = {
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: FRAMERATE,
    actions_sha256: sha256Json(actions),
    state_sha256: stateSha,
  };
  return sha256Json(payload);
}

const AGENTS = [
  { id: 'baseline_greedy_nearest', tier: 'baseline', fn: solveBaseline },
  { id: 'tas_maze_beam_v1', tier: 'tas', fn: solveTasMaze },
];

const results = [];

for (const scenario of SCENARIOS) {
  for (const agent of AGENTS) {
    const t0 = performance.now();
    const { actions, summary } = agent.fn(scenario);
    const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));

    // Double-run determinism verification via independent replay
    const runA = replayActions(scenario, actions);
    const runB = replayActions(scenario, actions);

    const actionsSha = sha256Json(actions);
    const detA = makeDeterminismHash(scenario, actions, runA.state_sha256);
    const detB = makeDeterminismHash(scenario, actions, runB.state_sha256);

    const verified =
      runA.state_sha256 === runB.state_sha256 &&
      runA.state_sha256 === summary.state_sha256 &&
      detA === detB;

    if (!verified) {
      throw new Error(
        `Determinism failure on ${scenario.level_id} / ${agent.id}: ${detA} vs ${detB}`
      );
    }

    const replay = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.rng_seed,
      tick_rate_hz: FRAMERATE,
      actions,
      final_score: runA.waves_cleared,
      frames_or_moves: runA.ticks,
      metric_label: 'Waves cleared',
      higher_is_better: true,
      solved: runA.solved,
      determinism_hash: detA,
      agent_id: agent.id,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `Upstream ${UPSTREAM_REPO} (MIT, commit ${COMMIT_SHA.slice(0, 10)}, 3 tests). scenario=${scenario.level_id}, status=${runA.status}, waves=${runA.waves_cleared}/${runA.total_waves}, lives=${runA.lives_remaining}/${runA.starting_life}, gold_spent=${runA.gold_spent}, score=${runA.score}, path_len=${runA.final_path_length}, towers=${runA.towers_count}, actions=${actions.length}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: 'MIT',
        agent_tier: agent.tier,
        prng: 'mulberry32',
        actions_sha256: actionsSha,
        state_sha256: runA.state_sha256,
        replay_verified: true,
        solved: runA.solved,
        status: runA.status,
        waves_cleared: runA.waves_cleared,
        total_waves: runA.total_waves,
        lives_remaining: runA.lives_remaining,
        starting_life: runA.starting_life,
        gold_spent: runA.gold_spent,
        money_remaining: runA.money_remaining,
        game_score: runA.score,
        enemies_killed: runA.enemies_killed,
        enemies_leaked: runA.enemies_leaked,
        enemies_spawned: runA.enemies_spawned,
        final_path_length: runA.final_path_length,
        towers_count: runA.towers_count,
        valid_actions: runA.valid_actions,
        invalid_actions: runA.invalid_actions,
        elapsed_sec: elapsedSec,
      },
    };

    const filename = `${GAME_ID}_${scenario.level_id}_${agent.id}.json`;
    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(replay, null, 2) + '\n');

    results.push({
      filename,
      level_id: scenario.level_id,
      agent_id: agent.id,
      solved: runA.solved,
      waves: `${runA.waves_cleared}/${runA.total_waves}`,
      lives: `${runA.lives_remaining}/${runA.starting_life}`,
      gold_spent: runA.gold_spent,
      score: runA.score,
      path_len: runA.final_path_length,
      ticks: runA.ticks,
      actions: actions.length,
      determinism_hash: detA,
      actions_sha256: actionsSha,
      state_sha256: runA.state_sha256,
      elapsed_sec: elapsedSec,
    });
  }
}

console.log(JSON.stringify(results, null, 2));
