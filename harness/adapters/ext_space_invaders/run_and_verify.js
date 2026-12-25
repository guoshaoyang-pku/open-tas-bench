'use strict';

const fs = require('fs');
const path = require('path');
const {
  COMMIT_SHA,
  GAME_ID,
  TICK_RATE_HZ,
  DEFAULT_UPSTREAM_DIR,
  runSession,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const MAX_TICKS = 1800; // 30s at 60 Hz

function noopBaselinePolicy(_state, t) {
  // Press Space on tick 0 to transition Start -> Play, then hold no movement keys.
  return t === 0 ? 'S' : 'N';
}

function scriptedAimDodgePolicy(state, t) {
  if (t === 0 || state.state === 'Start') return 'S';
  if (state.state !== 'Play' || state.player_x == null) return 'N';

  const px = state.player_x;
  const py = state.player_y != null ? state.player_y : 500;

  // Dodge imminent enemy bullets descending near the player ship.
  const threats = (state.enemy_bullets || []).filter(
    (b) => b.y > py - 95 && b.y < py + 12 && Math.abs(b.x - px) < 28
  );
  if (threats.length > 0) {
    threats.sort((a, b) => b.y - a.y);
    const nearest = threats[0];
    // Move away from the nearest threat, respecting screen bounds [40, 760].
    if (nearest.x >= px && px > 45) return 'L';
    if (nearest.x < px && px < 755) return 'R';
    return px < 400 ? 'R' : 'L';
  }

  // Otherwise track the nearest living alien column (preferring lowest row).
  const aliens = state.alien_positions || [];
  if (aliens.length === 0) return 'N';
  let best = aliens[0];
  let bestDist = Infinity;
  for (const a of aliens) {
    const dist = Math.abs(a.x - px) - a.y * 0.25;
    if (dist < bestDist) {
      bestDist = dist;
      best = a;
    }
  }

  const dx = best.x - px;
  if (dx < -8) return 'L';
  if (dx > 8) return 'R';
  return 'N';
}

async function runAndVerify({
  filename,
  agentId,
  agentTier,
  policyName,
  policyFn,
  notes,
  maxTicks = MAX_TICKS,
}) {
  // Record action tape on live policy run
  const tapeRun = await runSession({
    upstreamDir: DEFAULT_UPSTREAM_DIR,
    seed: SEED,
    policy: policyFn,
    maxTicks,
    sampleInterval: 1,
  });

  // Double-run verification strictly replaying the recorded action tape in two fresh sessions
  const verify1 = await runSession({
    upstreamDir: DEFAULT_UPSTREAM_DIR,
    seed: SEED,
    actions: tapeRun.actions,
    sampleInterval: 1,
  });
  const verify2 = await runSession({
    upstreamDir: DEFAULT_UPSTREAM_DIR,
    seed: SEED,
    actions: tapeRun.actions,
    sampleInterval: 1,
  });

  if (verify1.hash !== verify2.hash || tapeRun.hash !== verify1.hash) {
    throw new Error(
      `Determinism mismatch for ${filename}: tape=${tapeRun.hash} v1=${verify1.hash} v2=${verify2.hash}`
    );
  }

  const fsState = verify1.finalState;
  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: 'wave-1',
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: tapeRun.actions,
    final_score: fsState.score,
    frames_or_moves: verify1.frames_or_moves,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: `sha256:${verify1.hash}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      final_state: fsState.state,
      aliens_destroyed: fsState.aliens_total - fsState.aliens_alive,
      aliens_alive: fsState.aliens_alive,
      aliens_total: fsState.aliens_total,
      health_remaining: fsState.health,
      lives_remaining: fsState.lives,
      player_x: fsState.player_x,
      player_y: fsState.player_y,
      policy: policyName,
      upstream_repo: ['https:', '', 'github.com', 'StrykerKKD', 'SpaceInvaders'].join('/'),
      upstream_license: 'MIT',
      runtime: 'headless_puppeteer_virtual_raf_clock',
      rng_algo: 'mulberry32_plus_phaser_rnd_sow',
      elapsed_sec: Number(verify1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number((verify1.frames_or_moves / Math.max(verify1.elapsedSec, 1e-6)).toFixed(2)),
      verified_double_run_hashes: [verify1.hash, verify2.hash],
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return { outPath, payload };
}

async function main() {
  const baseline = await runAndVerify({
    filename: 'ext_space_invaders_baseline_noop_seed42.json',
    agentId: 'noop_baseline',
    agentTier: 'baseline',
    policyName: 'noop_stationary_autofire',
    policyFn: noopBaselinePolicy,
    notes:
      'Stationary no-op baseline (Space on tick 0 to enter Play, then N) over unmodified StrykerKKD/SpaceInvaders in headless Puppeteer with virtualized rAF/clock (seed=42, 60 Hz).',
  });

  const scripted = await runAndVerify({
    filename: 'ext_space_invaders_scripted_aim_dodge_seed42.json',
    agentId: 'scripted_aim_dodge',
    agentTier: 'agent',
    policyName: 'scripted_aim_dodge_autofire',
    policyFn: scriptedAimDodgePolicy,
    notes:
      'Deterministic bullet-dodging and alien-tracking scripted policy over unmodified StrykerKKD/SpaceInvaders in headless Puppeteer with virtualized rAF/clock (seed=42, 60 Hz).',
  });

  for (const r of [baseline, scripted]) {
    console.log(
      JSON.stringify({
        file: path.basename(r.outPath),
        score: r.payload.final_score,
        aliens_destroyed: r.payload.extra.aliens_destroyed,
        health: r.payload.extra.health_remaining,
        lives: r.payload.extra.lives_remaining,
        final_state: r.payload.extra.final_state,
        frames: r.payload.frames_or_moves,
        elapsed_sec: r.payload.extra.elapsed_sec,
        throughput: r.payload.extra.throughput_ticks_per_sec,
        hash: r.payload.determinism_hash,
      })
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
