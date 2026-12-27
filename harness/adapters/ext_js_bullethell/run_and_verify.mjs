import fs from 'node:fs';
import path from 'node:path';
import {
  BTN,
  COMMIT_SHA,
  GAME_ID,
  LEVEL_ID,
  MAX_TICKS_BUDGET,
  TICK_RATE_HZ,
  UPSTREAM_DIR,
  UPSTREAM_REPO,
  runEpisode,
} from './adapter.mjs';

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const ADAPTER_DIR = path.join(REPO_ROOT, 'harness', 'adapters', 'ext_js_bullethell');

function baselineNoop() {
  return 0;
}

function scriptedDodgeFire(state) {
  let mask = BTN.FIRE;
  const px = state.player.x;
  const py = state.player.y;
  const pr = state.player.r;
  const W = state.width;
  const H = state.mapHeight;

  let fx = 0;
  let fy = 0;
  let imminentHit = false;

  // Repel from enemy bullets using short-horizon closest approach
  for (const b of state.bullets) {
    const dx = px - b.x;
    const dy = py - b.y;
    const d0 = Math.hypot(dx, dy);
    const dangerR = pr + b.r + 65;

    if (d0 < pr + b.r + 12) {
      imminentHit = true;
    }

    // Closest point of approach over next 12 ticks
    const vSq = b.vx * b.vx + b.vy * b.vy;
    let tStar = 0;
    if (vSq > 0.01) {
      tStar = Math.max(0, Math.min(12, (dx * b.vx + dy * b.vy) / vSq));
    }
    const cx = b.x + b.vx * tStar;
    const cy = b.y + b.vy * tStar;
    const cdx = px - cx;
    const cdy = py - cy;
    const cd = Math.hypot(cdx, cdy);

    if (cd < dangerR) {
      const w = Math.pow((dangerR - cd) / dangerR, 2) * 14;
      const nx = cd > 0.01 ? cdx / cd : (b.vy !== 0 ? Math.sign(-b.vy) : 1);
      const ny = cd > 0.01 ? cdy / cd : 0.25;
      fx += nx * w;
      fy += ny * w;
    }
  }

  // Repel from nearby enemies to avoid contact damage
  let targetEnemy = null;
  let bestTargetScore = -Infinity;
  for (const e of state.enemies) {
    const dx = px - e.x;
    const dy = py - e.y;
    const d = Math.hypot(dx, dy);
    const safeR = pr + e.r + 80;
    if (d < pr + e.r + 16 && e.y > py - 40) {
      imminentHit = true;
    }
    if (d < safeR) {
      const w = Math.pow((safeR - d) / safeR, 2) * 12;
      const nx = d > 0.01 ? dx / d : 1;
      const ny = d > 0.01 ? dy / d : 1;
      fx += nx * w;
      fy += ny * w;
    }
    if (e.y < py - 25 && e.y > -20) {
      const sc = e.y - Math.abs(e.x - px) * 0.45;
      if (sc > bestTargetScore) {
        bestTargetScore = sc;
        targetEnemy = e;
      }
    }
  }

  // Gentle attraction toward lowest/nearest enemy above for firing
  if (targetEnemy) {
    const tx = targetEnemy.x - px;
    if (Math.abs(tx) > 10) {
      fx += Math.sign(tx) * Math.min(2.2, Math.abs(tx) / 45);
    }
  } else {
    // Drift back toward horizontal center when clear
    fx += (W / 2 - px) * 0.025;
  }

  // Prefer lower-middle vertical band
  const homeY = H * 0.78;
  fy += (homeY - py) * 0.03;

  // Soft wall margins
  if (px < 48) fx += 6;
  if (px > W - 48) fx -= 6;
  if (py < H * 0.45) fy += 5;
  if (py > H - 44) fy -= 6;

  if (fx < -0.55) mask |= BTN.LEFT;
  else if (fx > 0.55) mask |= BTN.RIGHT;
  if (fy < -0.55) mask |= BTN.UP;
  else if (fy > 0.55) mask |= BTN.DOWN;

  if (imminentHit && state.player.invulnTime === 0 && state.bombs > 0) {
    mask |= BTN.BOMB;
  }

  return mask;
}

function writeReplay({ fileName, agentId, run }) {
  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: run.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run.actions,
    final_score: run.final_score,
    frames_or_moves: run.frames_or_moves,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: run.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: run.verified_double_run,
    notes: `Strict hard 0-death target: clear Level 1 (advance LEVEL[0] -> level 1) with deaths === 0 within ${MAX_TICKS_BUDGET} ticks. outcome=${run.outcome}, end_reason=${run.end_reason}, deaths=${run.deaths}, hits=${run.hits}, solved=${run.solved}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: 'MIT',
      solved: run.solved,
      cleared: run.cleared,
      outcome: run.outcome,
      end_reason: run.end_reason,
      deaths: run.deaths,
      hits: run.hits,
      first_hit_tick: run.first_hit_tick,
      first_death_tick: run.first_death_tick,
      level_reached: run.level_reached,
      lives_remaining: run.lives_remaining,
      bombs_remaining: run.bombs_remaining,
      bombs_used: run.bombs_used,
      slowdowns_used: run.slowdowns_used,
      enemies_spawned: run.enemies_spawned,
      enemies_killed: run.enemies_killed,
      enemies_remaining: run.enemies_remaining,
      to_spawn_remaining: run.to_spawn_remaining,
      score_mult: run.score_mult,
      max_bullets_on_screen: run.max_bullets_on_screen,
      shots_held_ticks: run.shots_held_ticks,
      actions_sha256: run.actions_sha256,
      elapsed_sec: run.elapsed_sec,
    },
  };
  const outPath = path.join(RUNS_DIR, fileName);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return path.relative(REPO_ROOT, outPath);
}

function runDoubleVerified(name, agentId, agentTier, seed, policy, fileName) {
  const r1 = runEpisode({ seed, policy });
  const r2 = runEpisode({ seed, policy });
  const match = r1.determinism_hash === r2.determinism_hash && r1.actions_sha256 === r2.actions_sha256;
  if (!match) {
    throw new Error(
      `Determinism check FAILED for ${name} (seed=${seed}): ` +
      `hash1=${r1.determinism_hash} vs hash2=${r2.determinism_hash}`
    );
  }
  r1.verified_double_run = true;
  const replayFile = writeReplay({ fileName, agentId, run: r1 });
  console.log(
    `[OK] ${name} (seed=${seed}): solved=${r1.solved} cleared=${r1.cleared} ` +
    `outcome=${r1.outcome} end=${r1.end_reason} ticks=${r1.frames_or_moves} ` +
    `deaths=${r1.deaths} hits=${r1.hits} score=${r1.final_score} ` +
    `killed=${r1.enemies_killed}/${r1.enemies_spawned} bombsUsed=${r1.bombs_used} ` +
    `hash=${r1.determinism_hash.slice(0, 19)}... elapsed=${r1.elapsed_sec}s`
  );
  return {
    name,
    agent_id: agentId,
    agent_tier: agentTier,
    rng_seed: seed,
    replay_file: replayFile,
    solved: r1.solved,
    cleared: r1.cleared,
    outcome: r1.outcome,
    end_reason: r1.end_reason,
    deaths: r1.deaths,
    hits: r1.hits,
    first_hit_tick: r1.first_hit_tick,
    first_death_tick: r1.first_death_tick,
    level_reached: r1.level_reached,
    lives_remaining: r1.lives_remaining,
    bombs_remaining: r1.bombs_remaining,
    bombs_used: r1.bombs_used,
    slowdowns_used: r1.slowdowns_used,
    enemies_spawned: r1.enemies_spawned,
    enemies_killed: r1.enemies_killed,
    enemies_remaining: r1.enemies_remaining,
    to_spawn_remaining: r1.to_spawn_remaining,
    frames_or_moves: r1.frames_or_moves,
    final_score: r1.final_score,
    score_mult: r1.score_mult,
    max_bullets_on_screen: r1.max_bullets_on_screen,
    shots_held_ticks: r1.shots_held_ticks,
    actions_sha256: r1.actions_sha256,
    determinism_hash: r1.determinism_hash,
    verified_double_run: true,
    elapsed_sec: r1.elapsed_sec,
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const runs = [
    runDoubleVerified(
      'baseline_noop',
      'baseline_noop',
      'baseline',
      42,
      baselineNoop,
      'ext_js_bullethell_baseline_noop_seed42.json'
    ),
    runDoubleVerified(
      'scripted_dodge_fire',
      'scripted_dodge_fire',
      'scripted',
      42,
      scriptedDodgeFire,
      'ext_js_bullethell_scripted_dodge_fire_seed42.json'
    ),
    runDoubleVerified(
      'scripted_dodge_fire_seed99',
      'scripted_dodge_fire',
      'scripted',
      99,
      scriptedDodgeFire,
      'ext_js_bullethell_scripted_dodge_fire_seed99.json'
    ),
  ];

  const r42 = runs.find((r) => r.name === 'scripted_dodge_fire');
  const r99 = runs.find((r) => r.name === 'scripted_dodge_fire_seed99');
  const seedDiverged = r42.determinism_hash !== r99.determinism_hash;
  if (!seedDiverged) {
    throw new Error('Seed divergence check FAILED: seed=42 and seed=99 produced identical hashes!');
  }
  console.log(`[OK] seed=42 vs seed=99 divergence verified.`);

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    commit_sha: COMMIT_SHA,
    upstream_license: 'MIT',
    local_checkout: UPSTREAM_DIR,
    level_id: LEVEL_ID,
    stage: 'LEVEL[0] (Level: 1)',
    win_condition: {
      description: `Strict hard 0-death clear: clear Level 1 (all 80 enemy spawns defeated and transition to level >= 1) with 0 deaths (deaths === 0) within ${MAX_TICKS_BUDGET} ticks (${(MAX_TICKS_BUDGET / TICK_RATE_HZ).toFixed(1)}s @ ${TICK_RATE_HZ} Hz).`,
      target_level_index: 1,
      max_deaths: 0,
      max_ticks_budget: MAX_TICKS_BUDGET,
    },
    tick_rate_hz: TICK_RATE_HZ,
    seed_divergence_verified: seedDiverged,
    generated_at: new Date().toISOString(),
    runs,
  };

  fs.writeFileSync(path.join(ADAPTER_DIR, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log('[OK] Wrote summary.json');
}

main();
