'use strict';

const fs = require('fs');
const path = require('path');
const {
  createRoygbivEnv,
  CLEAR_TARGET,
  PINNED_SHA,
  TICK_RATE_HZ,
} = require('./adapter');

const ROOT = path.resolve(__dirname, '../../..');
const RUNS_DIR = path.join(ROOT, 'submissions/runs');
const SEED = 42;
const GAME_ID = 'ext_roygbiv';

const UPGRADE_PRIORITY = {
  'BUCKSHOT': 100,
  'EMBER': 95,
  'WIDE LOAD': 100,
  'PUMP': 95,
  'SAWN OFF': 85,
  'KICKBACK': 80,
  'SPRINT': 95,
  'ARC': 90,
  'FLASH': 75,
  'MAGNET': 95,
  'PHOTOSYNTHESIS': 90,
  'THORNS': 85,
  'THICK SKIN': 80,
  'FROST': 95,
  'DOWNPOUR': 90,
  'BUBBLE': 85,
  'UNDERTOW': 80,
  'HALO': 100,
  'STORM': 95,
  'STOLEN HORN': 85,
  'MIRAGE': 80,
  'PRISM': 100,
  'REFRACTION': 95,
  'SUPERNOVA': 85,
  'GREED': 70,
};

function noopPolicy() {
  return 'N';
}

const MOVE_DIRS = [
  { tok: 'N', dx: 0, dy: 0 },
  { tok: 'U', dx: 0, dy: -1 },
  { tok: 'D', dx: 0, dy: 1 },
  { tok: 'L', dx: -1, dy: 0 },
  { tok: 'R', dx: 1, dy: 0 },
  { tok: 'UL', dx: -Math.SQRT1_2, dy: -Math.SQRT1_2 },
  { tok: 'UR', dx: Math.SQRT1_2, dy: -Math.SQRT1_2 },
  { tok: 'DL', dx: -Math.SQRT1_2, dy: Math.SQRT1_2 },
  { tok: 'DR', dx: Math.SQRT1_2, dy: Math.SQRT1_2 },
];

// Lightweight single-step reactive dodging, kiting, and XP-pickup policy.
function scriptedDodgeFirePolicy(state) {
  if (state.mode === 'up') {
    let bestIdx = 0;
    let bestRank = -1;
    for (let i = 0; i < state.cards.length; i++) {
      const name = state.UP[state.cards[i]] || '';
      const rank = UPGRADE_PRIORITY[name] || 50;
      if (rank > bestRank) {
        bestRank = rank;
        bestIdx = i;
      }
    }
    return String(bestIdx + 1);
  }

  const p = state.P;
  const dt = 1 / TICK_RATE_HZ;
  const spd = state.S.spd || 205;
  const margin = 220;
  const shotRange = 620 * state.S.rng;

  // Nearest enemy/boss for kiting distance reference
  let nearestE = null;
  let nearestDist = Infinity;
  for (const e of state.ents) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < nearestDist) {
      nearestDist = d;
      nearestE = e;
    }
  }
  if (state.boss) {
    const bd = Math.hypot(state.boss.x - p.x, state.boss.y - p.y);
    if (bd < nearestDist) {
      nearestDist = bd;
      nearestE = state.boss;
    }
  }

  // Nearest XP drop
  let nearestDrop = null;
  let dropDist = Infinity;
  for (const d of state.drops) {
    const dd = Math.hypot(d.x - p.x, d.y - p.y);
    if (dd < dropDist && dd < 420) {
      dropDist = dd;
      nearestDrop = d;
    }
  }

  let bestTok = 'N';
  let bestScore = -Infinity;

  for (const m of MOVE_DIRS) {
    const nx = Math.max(20, Math.min(state.AW - 20, p.x + m.dx * spd * dt * 4));
    const ny = Math.max(20, Math.min(state.AH - 20, p.y + m.dy * spd * dt * 4));

    let score = 0;

    // 1. Repulsion from enemies
    for (const e of state.ents) {
      const d = Math.hypot(e.x - nx, e.y - ny);
      const danger = e.r + p.r + (e.t === 3 && e.st >= 1 ? 150 : 95);
      if (d < danger) {
        score -= (danger - d) * 38;
      }
      if (d < 260) {
        score -= 4200 / (d + 25);
      }
    }

    // 2. Boss repulsion
    if (state.boss) {
      const b = state.boss;
      const bd = Math.hypot(b.x - nx, b.y - ny);
      if (bd < b.r + p.r + 160) {
        score -= (b.r + p.r + 160 - bd) * 55;
      }
      // Keep mid-range against boss so auto-shotgun keeps firing
      if (bd > shotRange + b.r) {
        score -= (bd - (shotRange + b.r)) * 1.1;
      }
    }

    // 3. Incoming heart projectile lookahead (4..14 ticks)
    for (const h of state.hearts) {
      for (const k of [2, 6, 10, 14]) {
        const hx = h.x + h.vx * dt * k;
        const hy = h.y + h.vy * dt * k;
        const hd = Math.hypot(hx - nx, hy - ny);
        if (hd < p.r + 36) {
          score -= 9000 / k;
        }
      }
    }

    // 4. Arena wall avoidance (don't get trapped in corners)
    if (nx < margin) score -= (margin - nx) * 3.5;
    if (nx > state.AW - margin) score -= (nx - (state.AW - margin)) * 3.5;
    if (ny < margin) score -= (margin - ny) * 3.5;
    if (ny > state.AH - margin) score -= (ny - (state.AH - margin)) * 3.5;

    // 5. Mild pull toward safe XP crumbs
    if (nearestDrop && nearestDist > 95) {
      const nd = Math.hypot(nearestDrop.x - nx, nearestDrop.y - ny);
      score += (dropDist - nd) * 1.4;
    }

    // 6. Mild kiting toward optimal auto-fire distance
    if (nearestE && !state.boss && nearestDist > shotRange * 0.9) {
      const ed = Math.hypot(nearestE.x - nx, nearestE.y - ny);
      score += (nearestDist - ed) * 0.8;
    }

    if (score > bestScore) {
      bestScore = score;
      bestTok = m.tok;
    }
  }

  return bestTok;
}

function runEpisode(policyFn, seed) {
  const env = createRoygbivEnv({ seed, maxTicks: CLEAR_TARGET.max_ticks });
  const actions = [];
  while (!env.isDone()) {
    const st = env.getState();
    const act = policyFn(st);
    actions.push(act);
    env.step(act);
  }
  return { actions, summary: env.getSummary(actions) };
}

function compressActions(actions) {
  // Keep raw action list under schema (array of strings) — compact enough for <=9000 ticks
  return actions;
}

function verifyAndSave(agentId, policyFn, filename, notes) {
  console.log(`\n=== Running ${agentId} (seed=${SEED}, double-run) ===`);
  const run1 = runEpisode(policyFn, SEED);
  const run2 = runEpisode(policyFn, SEED);

  if (run1.summary.determinism_hash !== run2.summary.determinism_hash) {
    throw new Error(
      `NON-DETERMINISM DETECTED for ${agentId}: ${run1.summary.determinism_hash} !== ${run2.summary.determinism_hash}`
    );
  }
  if (run1.summary.kills !== run2.summary.kills || run1.summary.ticks !== run2.summary.ticks) {
    throw new Error(`STATE MISMATCH for ${agentId}`);
  }

  const s = run1.summary;
  console.log(
    `VERIFIED: ticks=${s.ticks} mode=${s.mode} time_s=${s.time_s} kills=${s.kills} ` +
      `lvl=${s.lvl}/7 lit=${s.lit} hits=${s.hits_taken} death_tick=${s.first_death_tick} ` +
      `boss_phase=${s.boss_max_phase} boss_min_hp=${s.boss_min_hp} solved=${s.solved}`
  );
  console.log(`  achievements=${JSON.stringify(s.achievements)}`);
  console.log(`  upgrades=${JSON.stringify(s.upgrades_picked)}`);
  console.log(`  hash=${s.determinism_hash}`);

  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: CLEAR_TARGET.level_id,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: compressActions(run1.actions),
    final_score: s.score,
    frames_or_moves: s.ticks,
    metric_label: 'kills (unicorns felled)',
    higher_is_better: true,
    determinism_hash: s.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      clear_target: CLEAR_TARGET,
      solved: s.solved,
      end_mode: s.mode,
      time_s: s.time_s,
      kills: s.kills,
      lvl: s.lvl,
      max_lvl: s.max_lvl,
      lit_at_end: s.lit,
      hits_taken: s.hits_taken,
      hit_ticks: s.hit_ticks,
      first_death_tick: s.first_death_tick,
      band_unlock_ticks: s.band_unlock_ticks,
      upgrades_picked: s.upgrades_picked,
      max_enemies_on_screen: s.max_enemies_on_screen,
      max_hearts_on_screen: s.max_hearts_on_screen,
      boss_spawn_tick: s.boss_spawn_tick,
      boss_max_phase: s.boss_max_phase,
      boss_min_hp: s.boss_min_hp,
      boss_defeated: s.boss_defeated,
      achievements: s.achievements,
      double_run_hash_match: true,
    },
  };

  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const outPath = path.join(RUNS_DIR, filename);
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`  saved -> ${path.relative(ROOT, outPath)}`);
  return payload;
}

function main() {
  verifyAndSave(
    'baseline_noop',
    noopPolicy,
    'ext_roygbiv_baseline_noop_seed42.json',
    'Deterministic no-op baseline (always emits N; auto-aim shotgun fires when enemies enter range, no dodging or upgrade selection). Honest double-run SHA-256 verified.'
  );
  verifyAndSave(
    'scripted_dodge_fire',
    scriptedDodgeFirePolicy,
    'ext_roygbiv_scripted_dodge_fire_seed42.json',
    'Lightweight single-step reactive dodging, kiting, XP-pickup, and priority upgrade selection agent. Honest double-run SHA-256 verified against strict full_spectrum_boss_perfect_speed150 target.'
  );
}

main();
