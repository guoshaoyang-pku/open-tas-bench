import fs from 'node:fs';
import path from 'node:path';
import { createWorld, slope } from './core/pinertia.min.js';
import {
  COMMIT_SHA,
  GAME_ID,
  TICK_RATE_HZ,
  makePrng,
  buildTinyTableSolids,
  replayTinyTable,
  replayAimTarget,
} from './adapter.mjs';

const MAX_STEPS = 240 * 45; // 45s at 240 Hz = 10,800 steps
const OUT_DIR = '/dev/shm/pinertia_work/runs';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Run a reactive flipper policy and record the exact event-list actions it emits.
function runReactivePolicy(seed, params) {
  const world = createWorld();
  world.gravity = slope(6.5);
  for (const solid of buildTinyTableSolids()) world.put(solid);

  const start = { at: [220, 80, 13.5] };
  const ball = world.add(start);
  const prng = makePrng(seed);
  const launch = () => world.push(ball, [0, 1.78 + prng() * 0.4, 0]);

  let score = 0;
  let ballsLeft = 3;
  let leftDown = false;
  let rightDown = false;
  let leftReleaseAt = -1;
  let rightReleaseAt = -1;
  let leftNextAt = 0;
  let rightNextAt = 0;
  let pendingLeft = -1;
  let pendingRight = -1;
  const actions = [];

  launch();
  for (let step = 0; step < MAX_STEPS && ballsLeft > 0; step++) {
    const b = world.balls[0];
    if (b && b.x < 195 && b.y < params.yThresh && b.y > 70 && b.vy < params.vyMax) {
      if (b.x <= params.xRightEdge && b.x >= -150 && pendingLeft < 0 && !leftDown && step >= leftNextAt) {
        pendingLeft = step + params.delayLeft;
      }
      if (b.x >= params.xLeftEdge && b.x <= 150 && pendingRight < 0 && !rightDown && step >= rightNextAt) {
        pendingRight = step + params.delayRight;
      }
    }

    if (pendingLeft === step) {
      pendingLeft = -1;
      leftDown = true;
      leftReleaseAt = step + params.hold;
      leftNextAt = leftReleaseAt + params.cooldown;
      world.power('left', true);
      actions.push({ step, id: 'left', on: true });
    }
    if (pendingRight === step) {
      pendingRight = -1;
      rightDown = true;
      rightReleaseAt = step + params.hold;
      rightNextAt = rightReleaseAt + params.cooldown;
      world.power('right', true);
      actions.push({ step, id: 'right', on: true });
    }
    if (leftDown && step >= leftReleaseAt) {
      leftDown = false;
      world.power('left', false);
      actions.push({ step, id: 'left', on: false });
    }
    if (rightDown && step >= rightReleaseAt) {
      rightDown = false;
      world.power('right', false);
      actions.push({ step, id: 'right', on: false });
    }

    world.step();
    for (const { solid } of world.hits) {
      if (solid.startsWith('bumper')) score += 100;
    }
    for (const { what, solid } of world.crossings) {
      if (what === 'enter' && solid === 'drain') {
        ballsLeft--;
        leftDown = false;
        rightDown = false;
        pendingLeft = -1;
        pendingRight = -1;
        leftNextAt = step + 1;
        rightNextAt = step + 1;
        world.place(ball, start);
        world.power('left', false);
        world.power('right', false);
        if (ballsLeft > 0) launch();
      }
    }
  }
  return { score, ballsLeft, actions };
}

// Convert actions to paired pulses [{ id, start, end }] for clean jitter mutation
function actionsToPulses(actions) {
  const open = new Map();
  const pulses = [];
  for (const a of actions) {
    if (a.on) {
      open.set(a.id, a.step);
    } else if (open.has(a.id)) {
      const start = open.get(a.id);
      if (a.step > start) pulses.push({ id: a.id, start, end: a.step });
      open.delete(a.id);
    }
  }
  for (const [id, start] of open.entries()) {
    pulses.push({ id, start, end: Math.min(start + 24, MAX_STEPS - 1) });
  }
  return pulses.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
}

function pulsesToActions(pulses) {
  const out = [];
  for (const p of pulses) {
    if (p.start >= 0 && p.start < MAX_STEPS) {
      out.push({ step: p.start, id: p.id, on: true });
      if (p.end > p.start && p.end < MAX_STEPS) {
        out.push({ step: p.end, id: p.id, on: false });
      }
    }
  }
  return out.sort((a, b) => a.step - b.step || a.id.localeCompare(b.id));
}

function optimizeTinyTable(seed) {
  const optRng = makePrng(seed * 7919 + 17);
  // 1) Reactive policy search
  let best = { score: -1, ballsLeft: -1, actions: [] };
  const yList = [155, 175, 195, 215, 235];
  const holdList = [18, 28, 40, 56];
  const delayList = [0, 4, 8, 14, 22];
  for (const yThresh of yList) {
    for (const hold of holdList) {
      for (const delay of delayList) {
        const res = runReactivePolicy(seed, {
          yThresh,
          vyMax: -0.05,
          xRightEdge: 25,
          xLeftEdge: -25,
          delayLeft: delay,
          delayRight: delay,
          hold,
          cooldown: 24,
        });
        if (res.score > best.score || (res.score === best.score && res.ballsLeft > best.ballsLeft)) {
          best = res;
        }
      }
    }
  }

  // Random reactive policy sampling
  for (let i = 0; i < 160; i++) {
    const res = runReactivePolicy(seed, {
      yThresh: 140 + Math.floor(optRng() * 130),
      vyMax: -0.02 - optRng() * 0.25,
      xRightEdge: -10 + Math.floor(optRng() * 70),
      xLeftEdge: -60 + Math.floor(optRng() * 70),
      delayLeft: Math.floor(optRng() * 32),
      delayRight: Math.floor(optRng() * 32),
      hold: 10 + Math.floor(optRng() * 60),
      cooldown: 10 + Math.floor(optRng() * 45),
    });
    if (res.score > best.score || (res.score === best.score && res.ballsLeft > best.ballsLeft)) {
      best = res;
    }
  }

  // 2) Exact 240-Hz pulse-timing mutation hill-climb
  let bestPulses = actionsToPulses(best.actions);
  let bestEval = replayTinyTable(seed, pulsesToActions(bestPulses), MAX_STEPS);

  const shifts = [-24, -12, -6, -3, -1, 1, 3, 6, 12, 24];
  for (let round = 0; round < 350 && bestPulses.length > 0; round++) {
    const idx = Math.floor(optRng() * bestPulses.length);
    const cand = bestPulses.map((p) => ({ ...p }));
    const mode = optRng();
    if (mode < 0.72) {
      const ds = shifts[Math.floor(optRng() * shifts.length)];
      const dh = mode < 0.35 ? shifts[Math.floor(optRng() * shifts.length)] : 0;
      cand[idx].start = Math.max(0, cand[idx].start + ds);
      cand[idx].end = Math.max(cand[idx].start + 4, Math.min(MAX_STEPS - 1, cand[idx].end + ds + dh));
    } else if (mode < 0.88) {
      // Flip both sides at once
      cand[idx].id = cand[idx].id === 'left' ? 'right' : 'left';
    } else {
      // Remove a pulse
      cand.splice(idx, 1);
    }
    const ev = replayTinyTable(seed, pulsesToActions(cand), MAX_STEPS);
    if (
      ev.score > bestEval.score ||
      (ev.score === bestEval.score && ev.balls_left > bestEval.balls_left) ||
      (ev.score === bestEval.score && ev.balls_left === bestEval.balls_left && cand.length < bestPulses.length)
    ) {
      bestPulses = cand;
      bestEval = ev;
    }
  }

  return { actions: pulsesToActions(bestPulses), eval: bestEval };
}

function writeAndVerify(filename, doc, replayFn, maxSteps) {
  const fullPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(fullPath, JSON.stringify(doc, null, 2) + '\n');
  const loaded = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const r1 = replayFn(loaded.rng_seed, loaded.actions, maxSteps);
  const r2 = replayFn(loaded.rng_seed, loaded.actions, maxSteps);
  if (r1.determinism_hash !== r2.determinism_hash || r1.determinism_hash !== loaded.determinism_hash) {
    throw new Error(`Hash mismatch for ${filename}: r1=${r1.determinism_hash} r2=${r2.determinism_hash} doc=${loaded.determinism_hash}`);
  }
  if (r1.score !== loaded.final_score || r1.frames_or_moves !== loaded.frames_or_moves) {
    throw new Error(`Metric mismatch for ${filename}`);
  }
  return { filename, ...loaded };
}

const verifiedAt = new Date().toISOString();
const summary = [];

for (const seed of [42, 99, 1337]) {
  const t0 = performance.now();
  const baseEval = replayTinyTable(seed, [], MAX_STEPS);
  const baseDoc = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `tiny_table_s${seed}`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: [],
    final_score: baseEval.score,
    frames_or_moves: baseEval.frames_or_moves,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: baseEval.determinism_hash,
    agent_id: 'baseline_no_flip',
    verified_at: verifiedAt,
    verified_double_run: true,
    extra: {
      table: 'tiny_table',
      source: 'examples/table.html',
      bumper_hits: baseEval.bumper_hits,
      balls_left: baseEval.balls_left,
      max_steps: MAX_STEPS,
      action_count: 0,
    },
  };
  writeAndVerify(`ext_js_pinertia_tiny_table_s${seed}_baseline.json`, baseDoc, replayTinyTable, MAX_STEPS);

  const tas = optimizeTinyTable(seed);
  const tasDoc = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `tiny_table_s${seed}`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: tas.actions,
    final_score: tas.eval.score,
    frames_or_moves: tas.eval.frames_or_moves,
    metric_label: 'score',
    higher_is_better: true,
    determinism_hash: tas.eval.determinism_hash,
    agent_id: 'tas_flipper_search_v1',
    verified_at: verifiedAt,
    verified_double_run: true,
    extra: {
      table: 'tiny_table',
      source: 'examples/table.html',
      bumper_hits: tas.eval.bumper_hits,
      balls_left: tas.eval.balls_left,
      max_steps: MAX_STEPS,
      action_count: tas.actions.length,
    },
  };
  writeAndVerify(`ext_js_pinertia_tiny_table_s${seed}_tas.json`, tasDoc, replayTinyTable, MAX_STEPS);
  const dt = ((performance.now() - t0) / 1000).toFixed(2);
  console.log(`tiny_table_s${seed} (${dt}s): baseline=${baseEval.score} (${baseEval.frames_or_moves} steps) | tas=${tas.eval.score} (${tas.eval.bumper_hits} bumpers, ${tas.eval.balls_left} balls left, ${tas.actions.length} events, ${tas.eval.frames_or_moves} steps)`);
  summary.push({
    level_id: `tiny_table_s${seed}`,
    seed,
    baseline_file: `ext_js_pinertia_tiny_table_s${seed}_baseline.json`,
    baseline_score: baseEval.score,
    baseline_frames: baseEval.frames_or_moves,
    baseline_hash: baseEval.determinism_hash,
    tas_file: `ext_js_pinertia_tiny_table_s${seed}_tas.json`,
    tas_score: tas.eval.score,
    tas_balls_left: tas.eval.balls_left,
    tas_actions: tas.actions.length,
    tas_frames: tas.eval.frames_or_moves,
    tas_hash: tas.eval.determinism_hash,
    elapsed_s: Number(dt),
  });
}

// Aim-target exact timing task (from examples/aim.mjs)
const AIM_MAX_STEPS = 240 * 3;
const aimBaseEval = replayAimTarget(42, [], AIM_MAX_STEPS);
const aimBaseDoc = {
  schema_version: '1.0',
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  level_id: 'aim_target_s42',
  rng_seed: 42,
  tick_rate_hz: TICK_RATE_HZ,
  actions: [],
  final_score: aimBaseEval.score,
  frames_or_moves: aimBaseEval.frames_or_moves,
  metric_label: 'steps_to_target',
  higher_is_better: false,
  determinism_hash: aimBaseEval.determinism_hash,
  agent_id: 'baseline_no_flip',
  verified_at: verifiedAt,
  verified_double_run: true,
  extra: {
    table: 'aim_target',
    source: 'examples/aim.mjs',
    hit: aimBaseEval.hit,
    max_steps: AIM_MAX_STEPS,
    action_count: 0,
  },
};
writeAndVerify('ext_js_pinertia_aim_target_s42_baseline.json', aimBaseDoc, replayAimTarget, AIM_MAX_STEPS);

let bestAim = null;
for (let step = 180; step <= 280; step++) {
  const actions = [{ step, id: 'flipper', on: true }];
  const ev = replayAimTarget(42, actions, AIM_MAX_STEPS);
  if (ev.hit && (!bestAim || ev.hit_step < bestAim.ev.hit_step)) {
    bestAim = { step, actions, ev };
  }
}
const aimTasDoc = {
  schema_version: '1.0',
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  level_id: 'aim_target_s42',
  rng_seed: 42,
  tick_rate_hz: TICK_RATE_HZ,
  actions: bestAim.actions,
  final_score: bestAim.ev.score,
  frames_or_moves: bestAim.ev.frames_or_moves,
  metric_label: 'steps_to_target',
  higher_is_better: false,
  determinism_hash: bestAim.ev.determinism_hash,
  agent_id: 'tas_exact_sweep_v1',
  verified_at: verifiedAt,
  verified_double_run: true,
  extra: {
    table: 'aim_target',
    source: 'examples/aim.mjs',
    hit: bestAim.ev.hit,
    flip_step: bestAim.step,
    max_steps: AIM_MAX_STEPS,
    action_count: bestAim.actions.length,
  },
};
writeAndVerify('ext_js_pinertia_aim_target_s42_tas.json', aimTasDoc, replayAimTarget, AIM_MAX_STEPS);
console.log(`aim_target_s42: baseline=MISS (${aimBaseEval.frames_or_moves} steps) | tas=HIT at step ${bestAim.ev.hit_step} (flip @ ${bestAim.step})`);
summary.push({
  level_id: 'aim_target_s42',
  seed: 42,
  baseline_file: 'ext_js_pinertia_aim_target_s42_baseline.json',
  baseline_score: aimBaseEval.score,
  baseline_frames: aimBaseEval.frames_or_moves,
  baseline_hit: aimBaseEval.hit,
  baseline_hash: aimBaseEval.determinism_hash,
  tas_file: 'ext_js_pinertia_aim_target_s42_tas.json',
  tas_score: bestAim.ev.score,
  tas_frames: bestAim.ev.frames_or_moves,
  tas_hit: bestAim.ev.hit,
  tas_flip_step: bestAim.step,
  tas_hash: bestAim.ev.determinism_hash,
});

fs.writeFileSync('/dev/shm/pinertia_work/summary.json', JSON.stringify({
  game_id: GAME_ID,
  commit_sha: COMMIT_SHA,
  tick_rate_hz: TICK_RATE_HZ,
  verified_at: verifiedAt,
  scenarios: summary,
}, null, 2) + '\n');
console.log('ALL_DOUBLE_RUN_VERIFIED_OK');
