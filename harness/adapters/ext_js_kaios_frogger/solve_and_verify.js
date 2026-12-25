'use strict';

const fs = require('fs');
const path = require('path');
const { TICK_HZ, TICK_DT_MS, COMMIT_SHA, createFroggerEnv, sha256Hex } = require('./adapter.js');

const OUT_DIR = '/tmp/otb_frogger/out';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Exact board constants from Tombarr/kaios-frogger/scripts/main.js
const CANVAS_W = 960;
const GRID = 80;
const CHAR_MIN_X = 0;
const CHAR_MAX_X = 11 * GRID; // 880
const START_ROW = 14;
const START_X = 6 * GRID; // 480

const GOALS = [
  { idx: 0, left: 33, right: 113 },
  { idx: 1, left: 237, right: 317 },
  { idx: 2, left: 441, right: 521 },
  { idx: 3, left: 645, right: 725 },
  { idx: 4, left: 849, right: 929 },
];

// Row definitions matching main.js initialize() verbatim
function makeRowSpecs() {
  return {
    3: { type: 'log', dir: 1, speed: 5, width: 254, starts: [80, 480, 800] },
    4: { type: 'turtle', dir: -1, speed: 6, width: 130, starts: [0, 240, 480, 720], seq: [0,1,2,3,3,2,1,0,0,0,0,0,0,0,0,0,0,0,0,0], rateMs: 200 },
    5: { type: 'log', dir: 1, speed: 7, width: 392, starts: [80, 800] },
    6: { type: 'log', dir: 1, speed: 3, width: 190, starts: [80, 480, 800] },
    7: { type: 'turtle', dir: -1, speed: 5, width: 200, starts: [0, 240, 560, 800], seq: [0,1,2,3,3,3,2,1,0,0,0,0,0,0,0,0,0,0,0,0,0], rateMs: 300 },
    8: { type: 'safe' },
    9: { type: 'road', dir: -1, speed: 3, width: 122, starts: [80, 560] },
    10: { type: 'road', dir: 1, speed: 12, width: 80, starts: [80, 560] },
    11: { type: 'road', dir: -1, speed: 4, width: 80, starts: [80, 560] },
    12: { type: 'road', dir: 1, speed: 3, width: 80, starts: [80, 560] },
    13: { type: 'road', dir: -1, speed: 4, width: 80, starts: [160, 480] },
    14: { type: 'safe' },
  };
}

function intersects(p1Left, p1Right, p2Left, p2Right) {
  return (p1Left > p2Left && p1Left < p2Right) || (p1Right > p2Left && p1Left < p2Right);
}

// Precompute obstacle left positions for each row at local tick t = 0..maxT
function precomputeRows(maxT) {
  const specs = makeRowSpecs();
  const state = {};
  for (const [rStr, sp] of Object.entries(specs)) {
    const r = Number(rStr);
    if (sp.type === 'safe') continue;
    const obs = sp.starts.slice();
    const frames = new Array(maxT + 1);
    for (let t = 0; t <= maxT; t++) {
      frames[t] = obs.slice();
      const delta = sp.dir * sp.speed;
      for (let i = 0; i < obs.length; i++) {
        let left = obs[i] + delta;
        if (left < -sp.width) left = CANVAS_W;
        else if (left >= CANVAS_W) left = -sp.width;
        obs[i] = left;
      }
    }
    state[r] = { spec: sp, frames };
  }
  return state;
}

function isSafeAt(rows, row, x, t, targetGoalIdx) {
  if (row === 14 || row === 8) return true;
  if (row === 2) {
    const g = GOALS[targetGoalIdx];
    return intersects(g.left, g.right, x, x + GRID);
  }
  const rd = rows[row];
  if (!rd) return false;
  const sp = rd.spec;
  const obs = rd.frames[t];
  let hit = false;
  for (let i = 0; i < obs.length; i++) {
    if (intersects(obs[i], obs[i] + sp.width, x, x + GRID)) {
      hit = true;
      break;
    }
  }
  if (sp.type === 'road') {
    return !hit;
  }
  if (sp.type === 'log') {
    return hit;
  }
  if (sp.type === 'turtle') {
    if (!hit) return false;
    // Turtle dive check (conservative: disallow underwater animation frames)
    const elapsedMs = (t + 1) * TICK_DT_MS;
    const seqIdx = Math.floor(elapsedMs / sp.rateMs) % sp.seq.length;
    if (sp.seq[seqIdx] === 3) return false;
    return true;
  }
  return false;
}

function rideDelta(rows, row, x) {
  const rd = rows[row];
  if (!rd) return x;
  if (rd.spec.type === 'log' || rd.spec.type === 'turtle') {
    let nx = x + rd.spec.dir * rd.spec.speed;
    if (nx > CHAR_MAX_X) nx = CHAR_MAX_X;
    if (nx < CHAR_MIN_X) nx = CHAR_MIN_X;
    return nx;
  }
  return x;
}

// Exact space-time BFS from (START_ROW, START_X) at local tick 0 to goal targetGoalIdx
function solveGoalBFS(targetGoalIdx, maxT = 300) {
  const rows = precomputeRows(maxT + 2);
  // Note: tick index in collision check after step k (1-based) corresponds to obstacle frame k-1.
  // Before action on step 1, obstacle positions are initial (frame 0).
  const key = (r, x) => (r << 10) | x;

  // Store parent pointers by layer: layers[t] = Map<packedState, {prevKey, action}>
  const initK = key(START_ROW, START_X);
  let frontier = [initK];
  const layers = [new Map([[initK, null]])];

  const ACTIONS_ORDER = ['U', 'L', 'R', 'N', 'D'];

  for (let t = 0; t < maxT; t++) {
    const nextLayer = new Map();
    const nextFrontier = [];

    for (let i = 0; i < frontier.length; i++) {
      const k = frontier[i];
      const r = k >> 10;
      const x = k & 1023;

      for (let ai = 0; ai < ACTIONS_ORDER.length; ai++) {
        const a = ACTIONS_ORDER[ai];
        let nr = r;
        let nx = x;
        if (a === 'U') {
          if (nr > 2) nr--;
        } else if (a === 'D') {
          if (nr < 14) nr++;
        } else if (a === 'L') {
          nx = Math.max(CHAR_MIN_X, nx - GRID);
        } else if (a === 'R') {
          nx = Math.min(CHAR_MAX_X, nx + GRID);
        }

        // Collision check happens at frame t (before render moves obstacles for frame t)
        if (!isSafeAt(rows, nr, nx, t, targetGoalIdx)) continue;

        if (nr === 2) {
          // Goal reached at step t+1!
          const pathActions = new Array(t + 1);
          pathActions[t] = a;
          let curK = k;
          for (let bt = t; bt > 0; bt--) {
            const info = layers[bt].get(curK);
            pathActions[bt - 1] = info.a;
            curK = info.prev;
          }
          return pathActions;
        }

        // After collision check, render shifts player if on log/turtle
        const rx = rideDelta(rows, nr, nx);
        const nk = key(nr, rx);
        if (!nextLayer.has(nk)) {
          nextLayer.set(nk, { prev: k, a });
          nextFrontier.push(nk);
        }
      }
    }

    layers.push(nextLayer);
    frontier = nextFrontier;
    if (frontier.length === 0) break;
  }
  return null;
}

function runAndDoubleVerify({ name, agentId, seed, actions, extraMeta = {} }) {
  const t0 = Date.now();
  const env1 = createFroggerEnv({ seed });
  const r1 = env1.replay(actions);
  const elapsedSec = Number(((Date.now() - t0) / 1000).toFixed(4));

  const env2 = createFroggerEnv({ seed });
  const r2 = env2.replay(actions);

  const detMatch = (r1.determinism_hash === r2.determinism_hash && r1.actions_sha256 === r2.actions_sha256);
  if (!detMatch) {
    throw new Error(`Determinism mismatch for ${name}: ${r1.determinism_hash} vs ${r2.determinism_hash}`);
  }

  const s = r1.snapshot;
  const usedActions = actions.slice(0, s.tick);
  const usedActionsHash = sha256Hex(JSON.stringify(usedActions));
  const usedDetHash = sha256Hex(usedActionsHash + '|' + JSON.stringify({
    tick: s.tick,
    score: s.score,
    lives: s.lives,
    deaths: s.deaths,
    goalsReached: s.goalsReached,
    won: s.won,
    gameOver: s.gameOver,
    x: s.x,
    y: s.y,
    firstDeathTick: s.firstDeathTick,
    goalTicks: s.goalTicks,
    resetTicks: s.resetTicks,
    rngCalls: s.rngCalls,
  }));

  // Double-verify on exact trimmed actions slice too
  const env3 = createFroggerEnv({ seed });
  const r3 = env3.replay(usedActions);
  if (r3.determinism_hash !== usedDetHash) {
    throw new Error(`Trimmed determinism mismatch for ${name}`);
  }

  const endReason = s.won ? 'all_homes_cleared' : (s.gameOver ? 'game_over' : 'tick_cap');
  const scoreComposite = s.score + (s.won ? 5000 : 0) - 2000 * s.deaths - s.tick;

  const doc = {
    schema_version: '1.0',
    game_id: 'ext_js_kaios_frogger',
    commit_sha: COMMIT_SHA,
    level_id: 'classic_5homes_0death_speedrun',
    rng_seed: seed,
    tick_rate_hz: TICK_HZ,
    actions: usedActions,
    final_score: s.score,
    frames_or_moves: s.tick,
    metric_label: 'game_score (native: +20/row, +1000/home; target: 5/5 homes, 0 deaths, min ticks)',
    higher_is_better: true,
    determinism_hash: usedDetHash,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    verified_double_run: true,
    notes: `${name}: goals=${s.goalsReached}/5, deaths=${s.deaths}, game_score=${s.score}, ticks=${s.tick}, won=${s.won}, rng_calls=${s.rngCalls}`,
    extra: {
      solved: s.won,
      end_reason: endReason,
      goals_reached: s.goalsReached,
      total_goals: 5,
      deaths: s.deaths,
      lives_remaining: s.lives,
      first_death_tick: s.firstDeathTick,
      goal_ticks: s.goalTicks,
      reset_ticks: s.resetTicks,
      final_x: s.x,
      final_y: s.y,
      final_row: s.row,
      composite_metric: scoreComposite,
      rng_calls: s.rngCalls,
      actions_sha256: usedActionsHash,
      elapsed_sec: elapsedSec,
      upstream_repo: 'https://github.com/Tombarr/kaios-frogger',
      upstream_license: 'MIT',
      ...extraMeta,
    },
  };

  const fname = `ext_js_kaios_frogger_${agentId}_seed${seed}.json`;
  const fpath = path.join(OUT_DIR, fname);
  fs.writeFileSync(fpath, JSON.stringify(doc, null, 2) + '\n');
  console.log(`[VERIFIED] ${fname} | score=${s.score} | goals=${s.goalsReached}/5 | deaths=${s.deaths} | ticks=${s.tick} | won=${s.won} | rng=${s.rngCalls} | det=${usedDetHash.slice(0, 19)}...`);
  return { fname, doc };
}

function main() {
  const tStart = Date.now();
  console.log('=== Solving exact space-time BFS for all 5 goals ===');
  const goalLegs = [];
  for (let g = 0; g < 5; g++) {
    const leg = solveGoalBFS(g, 250);
    if (!leg) throw new Error(`No 0-death path found for goal ${g}!`);
    console.log(`Goal ${g} (x=${GOALS[g].left}..${GOALS[g].right}): ${leg.length} ticks | ${leg.join('')}`);
    goalLegs.push({ g, ticks: leg.length, actions: leg });
  }

  // Chain all 5 goals together with 60-tick wait for setTimeout(reset, 2000) between homes
  // (plus safety buffer checked against actual reset tick in VM)
  const fullActions = [];
  // Order: shortest first doesn't even change sum (all reset to same initial state!), keep 0..4 or shortest-first
  for (let i = 0; i < goalLegs.length; i++) {
    fullActions.push(...goalLegs[i].actions);
    if (i < goalLegs.length - 1) {
      // setTimeout(reset, 2000) at 33.334ms/tick triggers on tick 60 after player-at-goal
      for (let w = 0; w < 60; w++) fullActions.push('N');
    }
  }

  // Test the chained actions in the real unmodified VM! If reset timing differs by 1 tick, adjust automatically.
  const testEnv = createFroggerEnv({ seed: 42 });
  let res = testEnv.replay(fullActions);
  console.log('CHAIN TEST:', res.snapshot);

  // If deaths > 0 or goals < 5, run closed-loop re-synced execution using exact resetTicks inside the VM
  let tasActions = fullActions;
  if (!res.snapshot.won || res.snapshot.deaths > 0) {
    console.log('Adjusting reset wait ticks dynamically to match exact setTimeout(reset, 2000) boundary...');
    const adaptive = [];
    const env = createFroggerEnv({ seed: 42 });
    for (let i = 0; i < goalLegs.length; i++) {
      const leg = goalLegs[i].actions;
      for (const a of leg) {
        adaptive.push(a);
        const st = env.step(a);
        if (st.goalsReached === i + 1) break;
        if (st.deaths > 0) {
          throw new Error(`Unexpected death on goal ${i} at tick ${st.tick} (row=${st.row}, x=${st.x})`);
        }
      }
      if (i < goalLegs.length - 1) {
        while (env.getSnapshot().frozen && !env.getSnapshot().won) {
          adaptive.push('N');
          env.step('N');
        }
      }
    }
    tasActions = adaptive;
  }

  // Baselines
  const noopActions = Array(600).fill('N');
  const rushUpActions = Array(600).fill('U');

  const results = [];
  for (const seed of [42, 99]) {
    results.push(runAndDoubleVerify({
      name: `baseline_noop_seed${seed}`,
      agentId: 'baseline_noop',
      seed,
      actions: noopActions,
      extraMeta: { policy_description: 'Idle noop baseline (600 ticks, no input).' },
    }));
    results.push(runAndDoubleVerify({
      name: `baseline_rush_up_seed${seed}`,
      agentId: 'baseline_rush_up',
      seed,
      actions: rushUpActions,
      extraMeta: { policy_description: 'Naive baseline spamming UP until game over.' },
    }));
    results.push(runAndDoubleVerify({
      name: `tas_spacetime_bfs_seed${seed}`,
      agentId: 'tas_spacetime_bfs',
      seed,
      actions: tasActions,
      extraMeta: {
        policy_description: 'Exact space-time BFS crossing solver over (row, x, t) for all 5 homes with 0-death hard constraint.',
        goal_leg_ticks: goalLegs.map((l) => l.ticks),
        goal_leg_actions: goalLegs.map((l) => l.actions.join('')),
        search_elapsed_sec: Number(((Date.now() - tStart) / 1000).toFixed(4)),
      },
    }));
  }

  const summary = {
    game_id: 'ext_js_kaios_frogger',
    upstream_repo: 'https://github.com/Tombarr/kaios-frogger',
    commit_sha: COMMIT_SHA,
    license: 'MIT',
    tick_rate_hz: TICK_HZ,
    level_id: 'classic_5homes_0death_speedrun',
    goal_leg_ticks: goalLegs.map((l) => l.ticks),
    generated_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    runs: results.map(({ fname, doc }) => ({
      file: fname,
      agent_id: doc.agent_id,
      rng_seed: doc.rng_seed,
      final_score: doc.final_score,
      frames_or_moves: doc.frames_or_moves,
      goals_reached: doc.extra.goals_reached,
      deaths: doc.extra.deaths,
      won: doc.extra.solved,
      end_reason: doc.extra.end_reason,
      rng_calls: doc.extra.rng_calls,
      actions_sha256: doc.extra.actions_sha256,
      determinism_hash: doc.determinism_hash,
      verified_double_run: doc.verified_double_run,
    })),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log('=== SUMMARY WRITTEN ===');
}

main();
