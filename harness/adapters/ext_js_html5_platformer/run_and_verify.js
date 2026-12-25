'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  createPlatformerEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
  TILE_SIZE,
} = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const ADAPTER_DIR = __dirname;
const GAME_ID = 'ext_js_html5_platformer';

function sha256Str(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function noopPolicy() {
  return 'N';
}

// Lightweight reactive scripted run-and-jump heuristic (no search/lookahead planning).
// Uses only local tile probes ahead of the hero hitbox.
function makeScriptedRunJumpPolicy() {
  let prevJumped = false;

  function tileAt(grid, col, row) {
    if (row < 0 || row >= grid.length) return 0;
    if (col < 0 || col >= grid[0].length) return 0;
    return grid[row][col];
  }

  return function scriptedRunJumpPolicy(state) {
    const grid = state.levelGrid;
    const hbLeft = state.hero.levelX + 25;
    const hbRight = hbLeft + 50;
    const hbBottom = state.hero.levelY + state.hero.spriteHeight;
    const footRow = Math.min(grid.length - 1, Math.floor((hbBottom + 4) / TILE_SIZE));
    const aheadColNear = Math.floor((hbRight + 10) / TILE_SIZE);
    const aheadColMid = Math.floor((hbRight + 28) / TILE_SIZE);
    const midRow = Math.max(0, Math.floor((state.hero.levelY + 28) / TILE_SIZE));

    const floorAheadNear = tileAt(grid, aheadColNear, footRow) !== 0;
    const floorAheadMid = tileAt(grid, aheadColMid, footRow) !== 0;
    const wallAhead = tileAt(grid, aheadColNear, midRow) !== 0 || tileAt(grid, aheadColMid, midRow) !== 0;
    const grounded = state.distanceFromFloor <= 0.5;

    let wantJump = false;

    if (state.hoverjump) {
      // With wings, keep hovering upward whenever floor ahead is missing or below mid-height
      if (!floorAheadNear || !floorAheadMid || state.hero.levelY > 360) {
        wantJump = true;
      }
    } else {
      // Traditional edge-triggered jump: release 1 tick if stuck holding jump on ground
      if (grounded && (!floorAheadNear || !floorAheadMid || wallAhead)) {
        wantJump = !prevJumped;
      } else if (!grounded && prevJumped && state.hero.velocityY < 0) {
        // Brief visual hold while ascending
        wantJump = true;
      }
    }

    prevJumped = wantJump;
    return wantJump ? 'RJ' : 'R';
  };
}

function runEpisode(policyFn, seed, maxTicks) {
  const env = createPlatformerEnv({ seed, tickRateHz: TICK_RATE_HZ, autoStart: true });
  const actions = [];
  let state = env.getState();

  while (state.tick < maxTicks && !state.done && !state.solved) {
    const act = policyFn(state);
    actions.push(act);
    state = env.step(act);
  }

  return {
    state,
    actions,
    digest: env.stateDigest(),
    upstreamUsesMathRandom: env.upstreamUsesMathRandom,
  };
}

function replayEpisode(actions, seed) {
  const env = createPlatformerEnv({ seed, tickRateHz: TICK_RATE_HZ, autoStart: true });
  let state = env.getState();
  for (let i = 0; i < actions.length; i++) {
    state = env.step(actions[i]);
  }
  return {
    state,
    digest: env.stateDigest(),
  };
}

function runAndVerify(agentId, policyFactory, seed, notes) {
  const t0 = Date.now();
  const r1 = runEpisode(policyFactory(), seed, CLEAR_TARGET.max_ticks);
  const r2 = replayEpisode(r1.actions, seed);
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(3));

  if (r1.digest !== r2.digest) {
    throw new Error(`Determinism mismatch for ${agentId} (seed=${seed}): ${r1.digest} vs ${r2.digest}`);
  }
  if (r1.state.points !== r2.state.points || r1.state.tick !== r2.state.tick) {
    throw new Error(`State mismatch for ${agentId} (seed=${seed}): points/tick diverged on replay`);
  }

  const s = r1.state;
  const actionsSha = sha256Str(JSON.stringify(r1.actions));
  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: CLEAR_TARGET.level_id,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: r1.actions,
    final_score: s.points,
    frames_or_moves: s.tick,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: r1.digest,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: true,
    notes,
    extra: {
      solved: s.solved,
      clear_target: CLEAR_TARGET,
      demo_complete: s.demoComplete,
      game_over: s.gameOver,
      alive_end: s.alive,
      first_death_tick: s.firstDeathTick,
      wings_collected: s.wingsCollected,
      wings_tick: s.wingsTick,
      cross_collected: s.crossCollected,
      cross_tick: s.crossTick,
      hoverjump_unlocked: s.hoverjump,
      final_x: Number(s.hero.levelX.toFixed(2)),
      final_y: Number(s.hero.levelY.toFixed(2)),
      max_x: Number(s.maxX.toFixed(2)),
      goal_x: s.goalX,
      progress_pct: s.progressPct,
      rng_calls: s.rngCalls,
      upstream_uses_math_random: r1.upstreamUsesMathRandom,
      rng_type: 'LCG_1664525_1013904223 (seeded stub; unused by upstream main.js)',
      actions_sha256: actionsSha,
      upstream_repo: 'https://github.com/ZeroDayArcade/HTML5_Platformer',
      assets_redistributed: false,
    },
  };

  const outPath = path.join(RUNS_DIR, `${GAME_ID}_${agentId}_seed${seed}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { outPath, record, elapsedSec };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  fs.mkdirSync(ADAPTER_DIR, { recursive: true });

  const noop42 = runAndVerify(
    'baseline_noop',
    () => noopPolicy,
    42,
    `No-op baseline on strict hard all-items target (${CLEAR_TARGET.level_id}, seed=42, 60 Hz Node VM).`
  );
  const runJump42 = runAndVerify(
    'scripted_run_jump',
    () => makeScriptedRunJumpPolicy(),
    42,
    `Lightweight reactive scripted run/jump agent on strict hard all-items target (${CLEAR_TARGET.level_id}, seed=42, 60 Hz Node VM).`
  );
  const runJump99 = runAndVerify(
    'scripted_run_jump',
    () => makeScriptedRunJumpPolicy(),
    99,
    `Seed=99 divergence check for scripted_run_jump (${CLEAR_TARGET.level_id}, 60 Hz Node VM). Upstream main.js makes 0 Math.random() calls.`
  );

  const seed99Diverged = runJump42.record.determinism_hash !== runJump99.record.determinism_hash;
  const all = [noop42, runJump42, runJump99];

  const summary = {
    game_id: GAME_ID,
    title: 'Platform Pillage (HTML5_Platformer)',
    upstream_repo: 'https://github.com/ZeroDayArcade/HTML5_Platformer',
    commit_sha: PINNED_SHA,
    upstream_license: 'MIT',
    level_id: CLEAR_TARGET.level_id,
    clear_target: CLEAR_TARGET,
    tick_rate_hz: TICK_RATE_HZ,
    seeds: [42, 99],
    upstream_uses_math_random: false,
    seed99_diverged: seed99Diverged,
    seed99_divergence_note: seed99Diverged
      ? 'Seed 99 produced a different state digest from seed 42.'
      : 'No divergence expected or observed: unmodified upstream main.js is purely deterministic and makes 0 Math.random() calls (seeded LCG is installed inside the VM context and counted).',
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    runs: all.map(({ outPath, record, elapsedSec }) => ({
      name: `${record.agent_id}_seed${record.rng_seed}`,
      agent_id: record.agent_id,
      seed: record.rng_seed,
      replay_file: path.relative(ROOT, outPath),
      solved: record.extra.solved,
      final_score: record.final_score,
      demo_complete: record.extra.demo_complete,
      game_over: record.extra.game_over,
      alive_end: record.extra.alive_end,
      first_death_tick: record.extra.first_death_tick,
      wings_collected: record.extra.wings_collected,
      wings_tick: record.extra.wings_tick,
      cross_collected: record.extra.cross_collected,
      cross_tick: record.extra.cross_tick,
      max_x: record.extra.max_x,
      goal_x: record.extra.goal_x,
      progress_pct: record.extra.progress_pct,
      frames_or_moves: record.frames_or_moves,
      rng_calls: record.extra.rng_calls,
      actions_sha256: record.extra.actions_sha256,
      determinism_hash: record.determinism_hash,
      verified_double_run: record.verified_double_run,
      elapsed_sec: elapsedSec,
    })),
  };

  const summaryPath = path.join(ADAPTER_DIR, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
