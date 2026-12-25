'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  createOutOfOfficeEnv,
  formatAction,
  PINNED_SHA,
  TICK_RATE_HZ,
  WORLD_W,
  WORLD_H,
} = require('../ext_out_of_office/adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const OUT_DIR = __dirname;

const GAME_ID = 'ext_out_of_office_hard';
const SEED = 42;
const DIF = 2; // HARD (DM[2] = 1.4x enemy HP and spawn counts)
const DIF_NAME = 'HARD';
const DIF_MULT = 1.4;
const LEVEL_ID = 'meadow_hard_gauntlet_w40';

const TARGET_WAVE = 40; // Wave 40 spawns final boss PHOTOCOPIER (k=12)
const PHOTOCOPIER_KIND = 12;
const BASELINE_MAX_TICKS = 80000;
const AGENT_MAX_TICKS = 80000;

// Priority order ported deterministically from upstream tools/sim.js.
const PERK_PRIORITY = [
  'PIERCING LIGHT',
  'HARD LIGHT',
  'HORN OF PLENTY',
  'SUPERNUMERARY',
  'THICK HIDE',
  'SECOND WIND',
  'MEADOW REGEN',
  'GALLOP',
  'FULL SPECTRUM',
  'A FOAL',
  'FROSTBITE',
  'SURE FOOTED',
  'LONG SHOT',
  'PRISM HEART',
  'END OF THE RAINBOW',
  'A SNACK',
];

function noopBaselinePolicy() {
  return 'N';
}

function scriptedKiteAimPolicy(state) {
  if (state.st === 'perk') {
    let bestIdx = 0;
    let bestRank = 999;
    for (let i = 0; i < state.opts.length; i++) {
      const idx = PERK_PRIORITY.indexOf(state.opts[i]);
      const rank = idx < 0 ? 99 : idx;
      if (rank < bestRank) {
        bestRank = rank;
        bestIdx = i;
      }
    }
    return `P:${bestIdx}`;
  }

  const p = state.P;
  let fx = 0;
  let fy = 0;
  let near = 0;
  let close = 0;

  // Kite away from nearby enemies weighted by closeness and size.
  for (let i = 0; i < state.en.length; i++) {
    const e = state.en[i];
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < 90) {
      const w = (90 - d) / 90;
      const mult = e.r > 10 ? 3 : 1;
      fx -= (dx / (d || 1)) * w * mult;
      fy -= (dy / (d || 1)) * w * mult;
      near++;
      if (d < e.r + 10) close++;
    }
  }

  // Collect nearby pickups when relatively safe.
  if (near < 3) {
    let bestPu = null;
    let bestDist = 200;
    for (let i = 0; i < state.pu.length; i++) {
      const u = state.pu[i];
      const d = Math.hypot(u.x - p.x, u.y - p.y);
      if (d < bestDist && (u.k !== 0 || p.hp < p.mhp * 0.8)) {
        bestDist = d;
        bestPu = u;
      }
    }
    if (bestPu) {
      fx += (bestPu.x - p.x) / (bestDist || 1);
      fy += (bestPu.y - p.y) / (bestDist || 1);
    }
  }

  // Avoid standing next to inkwells.
  for (let i = 0; i < state.we.length; i++) {
    const we = state.we[i];
    const dx = we.x - p.x;
    const dy = we.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.001 && d < 40) {
      fx -= dx / d;
      fy -= dy / d;
    }
  }

  // Sidestep incoming enemy spit.
  for (let i = 0; i < state.eb.length; i++) {
    const b = state.eb[i];
    const dx = p.x - b.x;
    const dy = p.y - b.y;
    const d = Math.hypot(dx, dy);
    if (d > 60) continue;
    const spd = Math.hypot(b.vx, b.vy);
    const along = (dx * b.vx + dy * b.vy) / (spd * d || 1);
    if (along < 0.7) continue;
    const w = (2 * (60 - d)) / 60;
    const side = dx * b.vy - dy * b.vx > 0 ? -1 : 1;
    fx += (-b.vy / 1.7) * w * side;
    fy += (b.vx / 1.7) * w * side;
  }

  // Keep off the arena walls.
  if (p.x < 60) fx += 1;
  if (p.x > WORLD_W - 60) fx -= 1;
  if (p.y < 60) fy += 1;
  if (p.y > WORLD_H - 60) fy -= 1;

  // Aim at nearest enemy (or nearest inkwell if no enemies).
  let target = null;
  let bestTargetDist = Infinity;
  for (let i = 0; i < state.en.length; i++) {
    const e = state.en[i];
    const d = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
    if (d < bestTargetDist) {
      bestTargetDist = d;
      target = e;
    }
  }
  if (!target && state.we.length > 0) {
    for (let i = 0; i < state.we.length; i++) {
      const we = state.we[i];
      const d = Math.abs(we.x - p.x) + Math.abs(we.y - p.y);
      if (d < bestTargetDist) {
        bestTargetDist = d;
        target = we;
      }
    }
  }

  const mx = target ? target.x - state.camX : 160;
  const my = target ? target.y - state.camY : 90;

  return formatAction({
    w: fy < -0.2 ? 1 : 0,
    a: fx < -0.2 ? 1 : 0,
    s: fy > 0.2 ? 1 : 0,
    d: fx > 0.2 ? 1 : 0,
    fire: 1,
    blink: close >= 4 && state.bc > 0 ? 1 : 0,
    mx,
    my,
  });
}

function computeHardHash(actions, metrics, seed, dif) {
  const h = crypto.createHash('sha256');
  h.update(
    JSON.stringify({
      game_id: GAME_ID,
      commit_sha: PINNED_SHA,
      level_id: LEVEL_ID,
      seed,
      dif,
      actions,
      metrics,
    })
  );
  return h.digest('hex');
}

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createOutOfOfficeEnv({ seed: SEED, dif: DIF });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';
  let deathTick = null;
  let photocopierSeen = false;
  let photocopierDefeated = false;
  let solved = false;
  let maxWave = 1;
  let maxBosses = 0;

  for (let i = 0; i < maxTicks; i++) {
    const stBefore = env.getState();
    const action = replayActions ? replayActions[i] : policyFn(stBefore, i);
    actions.push(action);
    const alive = env.step(action);
    const stAfter = env.getState();

    if (stAfter.wave > maxWave) maxWave = stAfter.wave;
    if (stAfter.bossK > maxBosses) maxBosses = stAfter.bossK;

    if (stAfter.dead && deathTick === null) {
      deathTick = stAfter.t;
    }

    const hasPhotocopier = stAfter.en.some((e) => e.k === PHOTOCOPIER_KIND);
    if (hasPhotocopier) {
      photocopierSeen = true;
    } else if (photocopierSeen && stAfter.wave >= TARGET_WAVE && !stAfter.dead) {
      photocopierDefeated = true;
      solved = true;
      endReason = 'victory_photocopier_cleared';
      break;
    }

    if (!alive) {
      endReason = 'game_over';
      break;
    }
    if (replayActions && i + 1 >= replayActions.length) {
      break;
    }
  }

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const metrics = env.getMetrics();
  const sha256 = computeHardHash(actions, metrics, SEED, DIF);

  return {
    actions,
    metrics,
    sha256,
    endReason,
    deathTick,
    photocopierSeen,
    photocopierDefeated,
    solved,
    maxWave,
    maxBosses,
    elapsedSec,
  };
}

function runAndDoubleVerify({
  name,
  outFile,
  agentId,
  agentTier,
  policyName,
  policyFn,
  maxTicks,
  notes,
}) {
  const run1 = executeEpisode(policyFn, maxTicks, null);
  const run2 = executeEpisode(null, run1.actions.length, run1.actions);

  if (run1.sha256 !== run2.sha256) {
    throw new Error(
      `Determinism mismatch for ${name}: run1=${run1.sha256} vs run2=${run2.sha256}`
    );
  }
  if (
    run1.metrics.kills !== run2.metrics.kills ||
    run1.metrics.wave !== run2.metrics.wave ||
    run1.metrics.lvl !== run2.metrics.lvl ||
    run1.metrics.bosses !== run2.metrics.bosses ||
    run1.metrics.t !== run2.metrics.t ||
    run1.deathTick !== run2.deathTick ||
    run1.solved !== run2.solved
  ) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: PINNED_SHA,
    level_id: LEVEL_ID,
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: run1.metrics.kills,
    frames_or_moves: run1.metrics.t,
    metric_label: 'kills',
    higher_is_better: true,
    determinism_hash: `sha256:${run1.sha256}`,
    agent_id: agentId,
    agent_tier: agentTier,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      solved: run1.solved,
      win_condition: 'Reach wave 40 on HARD (dif=2, 1.4x HP/spawns) and defeat PHOTOCOPIER (k=12) while alive',
      end_reason: run1.endReason,
      death_tick: run1.deathTick,
      kills: run1.metrics.kills,
      wave: run1.metrics.wave,
      max_wave_reached: run1.maxWave,
      target_wave: TARGET_WAVE,
      level: run1.metrics.lvl,
      xp: run1.metrics.xp,
      bosses_killed: run1.metrics.bosses,
      photocopier_seen: run1.photocopierSeen,
      photocopier_defeated: run1.photocopierDefeated,
      best_combo: run1.metrics.best_combo,
      ash_pct: run1.metrics.ash_pct,
      survival_ticks: run1.metrics.tm,
      actions_taken: run1.metrics.actions_taken,
      difficulty: DIF,
      difficulty_name: DIF_NAME,
      difficulty_multiplier: DIF_MULT,
      final_player_hp: run1.metrics.player_hp,
      final_player_mhp: run1.metrics.player_mhp,
      enemies_alive: run1.metrics.enemies_alive,
      wells_alive: run1.metrics.wells_alive,
      policy: policyName,
      max_ticks_budget: maxTicks,
      upstream_repo: 'https://github.com/js13kGames/out-of-office',
      upstream_license: 'Apache-2.0',
      rng_algo: 'lehmer_48271_mod_2147483647',
      elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
      throughput_ticks_per_sec: Number(
        (run1.metrics.t / Math.max(run1.elapsedSec, 1e-6)).toFixed(2)
      ),
      verified_double_run_hashes: [run1.sha256, run2.sha256],
    },
  };

  const outPath = path.join(RUNS_DIR, outFile);
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  return {
    name,
    agent_id: agentId,
    agent_tier: agentTier,
    replay_file: path.relative(REPO_ROOT, outPath),
    solved: run1.solved,
    end_reason: run1.endReason,
    death_tick: run1.deathTick,
    survival_ticks: run1.metrics.tm,
    frames_or_moves: run1.metrics.t,
    kills: run1.metrics.kills,
    wave: run1.metrics.wave,
    level: run1.metrics.lvl,
    bosses_killed: run1.metrics.bosses,
    photocopier_seen: run1.photocopierSeen,
    photocopier_defeated: run1.photocopierDefeated,
    best_combo: run1.metrics.best_combo,
    ash_pct: run1.metrics.ash_pct,
    final_player_hp: run1.metrics.player_hp,
    final_player_mhp: run1.metrics.player_mhp,
    enemies_alive: run1.metrics.enemies_alive,
    wells_alive: run1.metrics.wells_alive,
    sha256: `sha256:${run1.sha256}`,
    verified_double_run: true,
    elapsed_sec: Number(run1.elapsedSec.toFixed(4)),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const results = [
    runAndDoubleVerify({
      name: 'baseline_noop_hard',
      outFile: 'ext_out_of_office_hard_baseline_noop_seed42.json',
      agentId: 'noop_baseline',
      agentTier: 'baseline',
      policyName: 'noop',
      policyFn: noopBaselinePolicy,
      maxTicks: BASELINE_MAX_TICKS,
      notes: 'No-op baseline on HARD difficulty (dif=2, 1.4x enemy HP/spawns) reusing ext_out_of_office/adapter.js read-only over unmodified js13kGames/out-of-office (85075a69).',
    }),
    runAndDoubleVerify({
      name: 'scripted_kite_aim_hard',
      outFile: 'ext_out_of_office_hard_scripted_kite_aim_seed42.json',
      agentId: 'scripted_kite_aim_agent',
      agentTier: 'scripted',
      policyName: 'kite_sidestep_blink_aim_perk_priority',
      policyFn: scriptedKiteAimPolicy,
      maxTicks: AGENT_MAX_TICKS,
      notes: 'Scripted kite/sidestep/blink/aim/perk-priority agent on HARD difficulty (dif=2, 1.4x enemy HP/spawns) targeting Wave 40 PHOTOCOPIER clear; reusing ext_out_of_office/adapter.js read-only over unmodified js13kGames/out-of-office (85075a69).',
    }),
  ];

  const summary = {
    game_id: GAME_ID,
    upstream_repo: 'https://github.com/js13kGames/out-of-office',
    commit_sha: PINNED_SHA,
    upstream_license: 'Apache-2.0',
    reused_adapter: 'harness/adapters/ext_out_of_office/adapter.js (read-only)',
    level_id: LEVEL_ID,
    difficulty: {
      index: DIF,
      name: DIF_NAME,
      multiplier: DIF_MULT,
      available_difficulties: [
        { index: 0, name: 'EASY', multiplier: 0.7 },
        { index: 1, name: 'NORMAL', multiplier: 1.0 },
        { index: 2, name: 'HARD', multiplier: 1.4 },
      ],
    },
    win_condition: {
      description: 'Survive on HARD (dif=2, 1.4x enemy HP and spawn counts) to Wave 40 and defeat the PHOTOCOPIER final boss (k=12) while alive.',
      target_wave: TARGET_WAVE,
      final_boss: 'PHOTOCOPIER (k=12, base HP 2400, wave-40 HARD HP 16800)',
      boss_rota: [
        { wave: 5, name: 'CENSOR', kind: 3 },
        { wave: 10, name: 'ERASER', kind: 8 },
        { wave: 15, name: 'STAPLER', kind: 9 },
        { wave: 20, name: 'STAMP', kind: 10 },
        { wave: 25, name: 'SHREDDER', kind: 11 },
        { wave: 40, name: 'PHOTOCOPIER', kind: 12 },
      ],
      max_ticks_budget: AGENT_MAX_TICKS,
    },
    rng_seed: SEED,
    tick_rate_hz: TICK_RATE_HZ,
    generated_at: new Date().toISOString(),
    runs: results,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'summary.json'),
    `${JSON.stringify(summary, null, 2)}\n`,
    'utf8'
  );

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
