'use strict';

const fs = require('fs');
const path = require('path');
const {
  createOutOfOfficeEnv,
  formatAction,
  PINNED_SHA,
  TICK_RATE_HZ,
  WORLD_W,
  WORLD_H,
} = require('./adapter');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNS_DIR = path.join(REPO_ROOT, 'submissions', 'runs');
const SEED = 42;
const DIF = 1;
const LEVEL_ID = 'meadow_normal';
const BASELINE_MAX_TICKS = 3600;
const AGENT_MAX_TICKS = 10800;

// Priority order ported from upstream tools/sim.js (purely deterministic).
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

function executeEpisode(policyFn, maxTicks, replayActions = null) {
  const env = createOutOfOfficeEnv({ seed: SEED, dif: DIF });
  const actions = [];
  const t0 = process.hrtime.bigint();
  let endReason = 'max_ticks';

  for (let i = 0; i < maxTicks; i++) {
    const action = replayActions ? replayActions[i] : policyFn(env.getState(), i);
    actions.push(action);
    const alive = env.step(action);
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
  const sha256 = env.computeHash(actions);

  return {
    actions,
    metrics,
    sha256,
    endReason,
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
    run1.metrics.t !== run2.metrics.t
  ) {
    throw new Error(`Metric mismatch for ${name}`);
  }

  const payload = {
    schema_version: '1.0',
    game_id: 'ext_out_of_office',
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
      end_reason: run1.endReason,
      kills: run1.metrics.kills,
      wave: run1.metrics.wave,
      level: run1.metrics.lvl,
      xp: run1.metrics.xp,
      bosses_killed: run1.metrics.bosses,
      best_combo: run1.metrics.best_combo,
      ash_pct: run1.metrics.ash_pct,
      survival_ticks: run1.metrics.tm,
      actions_taken: run1.metrics.actions_taken,
      difficulty: DIF,
      final_player_hp: run1.metrics.player_hp,
      final_player_mhp: run1.metrics.player_mhp,
      enemies_alive: run1.metrics.enemies_alive,
      wells_alive: run1.metrics.wells_alive,
      policy: policyName,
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
    outPath,
    relPath: path.relative(REPO_ROOT, outPath),
    kills: run1.metrics.kills,
    wave: run1.metrics.wave,
    lvl: run1.metrics.lvl,
    bosses: run1.metrics.bosses,
    ticks: run1.metrics.t,
    endReason: run1.endReason,
    sha256: run1.sha256,
    elapsedSec: Number(run1.elapsedSec.toFixed(4)),
  };
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });

  const results = [
    runAndDoubleVerify({
      name: 'baseline_noop',
      outFile: 'ext_out_of_office_baseline_noop_seed42.json',
      agentId: 'noop_baseline',
      agentTier: 'baseline',
      policyName: 'noop',
      policyFn: noopBaselinePolicy,
      maxTicks: BASELINE_MAX_TICKS,
      notes: 'No-op baseline over unmodified js13kGames/out-of-office src/*.js in Node vm (seed=42, built-in Lehmer PRNG, fixed 60 Hz tick loop).',
    }),
    runAndDoubleVerify({
      name: 'scripted_kite_aim',
      outFile: 'ext_out_of_office_scripted_kite_aim_seed42.json',
      agentId: 'scripted_kite_aim_agent',
      agentTier: 'scripted',
      policyName: 'kite_sidestep_blink_aim_perk_priority',
      policyFn: scriptedKiteAimPolicy,
      maxTicks: AGENT_MAX_TICKS,
      notes: 'Scripted kite/sidestep/blink/aim/perk-priority agent (ported deterministically from upstream tools/sim.js) over unmodified js13kGames/out-of-office src/*.js in Node vm (seed=42, built-in Lehmer PRNG, fixed 60 Hz tick loop).',
    }),
  ];

  console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) {
  main();
}
