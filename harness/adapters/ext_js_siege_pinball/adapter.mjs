import crypto from 'node:crypto';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'ArsalanRC/siege';
const UPSTREAM_COMMIT = '535298ffa42fb1bca3a4861281f907e4714e9a32';
const GAME_ID = 'ext_js_siege_pinball';
const LICENSE = 'MIT';

const TICK_RATE_HZ = 60;
const DT = 1 / TICK_RATE_HZ;
const MAX_TICKS = 10800; // 180s max per 3-ball game at 60 Hz
const BASELINE_PLUNGER_HOLD_TICKS = 50; // ~0.7576 charge (PLUNGER_CHARGE_TIME = 1.1s)

const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/siege_pinball_work/siege');
const outDir = path.resolve(args[1] || '/dev/shm/siege_pinball_work/runs');
const summaryOut = args[2] ? path.resolve(args[2]) : null;
const tablesArg = args[3] ? args[3].split(',').filter(Boolean) : null;

fs.mkdirSync(outDir, { recursive: true });

// Minimal synchronous ESM resolve hook so Node v22.24.0 (--experimental-transform-types)
// loads unmodified ArsalanRC/siege TypeScript sources directly (mapping .js -> .ts).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      specifier.endsWith('.js') &&
      context.parentURL &&
      context.parentURL.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const tsCandidate = path.resolve(parentDir, specifier.slice(0, -3) + '.ts');
      if (fs.existsSync(tsCandidate)) {
        return { url: pathToFileURL(tsCandidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const gameMod = await import(pathToFileURL(path.join(repoDir, 'src/engine/game.ts')).href);
const tablesMod = await import(pathToFileURL(path.join(repoDir, 'src/engine/tables/index.ts')).href);
const flipperMod = await import(pathToFileURL(path.join(repoDir, 'src/engine/flipper.ts')).href);

const { createGame, stepGame, BALLS_PER_GAME, PLUNGER_CHARGE_TIME } = gameMod;
const { TABLE_IDS } = tablesMod;
const { FLIPPER_LENGTH } = flipperMod;

const TABLES_TO_RUN = tablesArg && tablesArg.length ? tablesArg : [...TABLE_IDS];

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function saveState(g) {
  return {
    ball: {
      pos: { x: g.ball.pos.x, y: g.ball.pos.y },
      vel: { x: g.ball.vel.x, y: g.ball.vel.y },
      radius: g.ball.radius,
    },
    left: { ...g.left, pivot: { x: g.left.pivot.x, y: g.left.pivot.y } },
    right: { ...g.right, pivot: { x: g.right.pivot.x, y: g.right.pivot.y } },
    phase: g.phase,
    score: g.score,
    ballNumber: g.ballNumber,
    ballsLeft: g.ballsLeft,
    targetsDown: [...g.targetsDown],
    gateOpen: g.gateOpen,
    siegeLevel: g.siegeLevel,
    plungerCharge: g.plungerCharge,
    cooldowns: Array.from(g.cooldowns.entries()),
    serveDelay: g.serveDelay,
    ballSave: g.ballSave,
    saveSpent: g.saveSpent,
    scoopHold: g.scoopHold ? { ...g.scoopHold } : null,
    lampsLit: Array.from(g.lampsLit.values()),
    targetActives: g.table.targets.map((t) => t.active),
    laneGateActive: g.table.laneGate.active,
    portcullisActive: g.table.portcullis.active,
    shutterActives: g.table.scoops.map((s) => s.shutter.active),
  };
}

function restoreState(g, s) {
  g.ball = {
    pos: { x: s.ball.pos.x, y: s.ball.pos.y },
    vel: { x: s.ball.vel.x, y: s.ball.vel.y },
    radius: s.ball.radius,
  };
  g.left = { ...s.left, pivot: { x: s.left.pivot.x, y: s.left.pivot.y } };
  g.right = { ...s.right, pivot: { x: s.right.pivot.x, y: s.right.pivot.y } };
  g.phase = s.phase;
  g.score = s.score;
  g.ballNumber = s.ballNumber;
  g.ballsLeft = s.ballsLeft;
  g.targetsDown = [...s.targetsDown];
  g.gateOpen = s.gateOpen;
  g.siegeLevel = s.siegeLevel;
  g.plungerCharge = s.plungerCharge;
  g.cooldowns.clear();
  for (const [k, v] of s.cooldowns) g.cooldowns.set(k, v);
  g.serveDelay = s.serveDelay;
  g.ballSave = s.ballSave;
  g.saveSpent = s.saveSpent;
  g.scoopHold = s.scoopHold ? { ...s.scoopHold } : null;
  g.lampsLit.clear();
  for (const k of s.lampsLit) g.lampsLit.add(k);
  for (let i = 0; i < g.table.targets.length; i++) g.table.targets[i].active = s.targetActives[i];
  g.table.laneGate.active = s.laneGateActive;
  g.table.portcullis.active = s.portcullisActive;
  for (let i = 0; i < g.table.scoops.length; i++) g.table.scoops[i].shutter.active = s.shutterActives[i];
}

function reactiveFlipperInput(g) {
  if (g.phase !== 'playing') return { left: false, right: false };
  const bx = g.ball.pos.x;
  const by = g.ball.pos.y;
  const vy = g.ball.vel.y;
  const lp = g.table.pivots.left;
  const rp = g.table.pivots.right;
  const centerX = (lp.x + rp.x) * 0.5;
  const py = lp.y;

  const inY = by > py - 45 && by < py + 115 && vy > -250;
  if (!inY) return { left: false, right: false };

  const left = bx >= lp.x - 45 && bx <= centerX + 20;
  const right = bx <= rp.x + 45 && bx >= centerX - 20;
  return { left, right };
}

function evaluateRolloutValue(
  g,
  baseScore,
  baseLevel,
  baseBallsLeft,
  baseSaveSpent,
  baseGateOpen,
  baseTargetsCount,
  baseLampsCount,
  aliveTicks,
  maxScoreDuring,
  keepsDelta
) {
  const ballsLost = baseBallsLeft - g.ballsLeft;
  const saveUsed = !baseSaveSpent && g.saveSpent && ballsLost === 0 ? 1 : 0;
  const scoreGain = g.score - baseScore;
  const levelGain = g.siegeLevel - baseLevel;
  const gateGain = g.gateOpen && !baseGateOpen ? 1 : 0;
  const targetsGain = g.targetsDown.filter(Boolean).length - baseTargetsCount;
  const lampsGain = g.lampsLit.size - baseLampsCount;
  return (
    scoreGain * 1.5 +
    (maxScoreDuring - baseScore) * 0.25 +
    levelGain * 45000 +
    keepsDelta * 45000 +
    gateGain * 8000 +
    targetsGain * 1500 +
    lampsGain * 350 +
    aliveTicks * 22 -
    ballsLost * 180000 -
    saveUsed * 65000
  );
}

function initStats() {
  return {
    bumpers: 0,
    slings: 0,
    targets: 0,
    gatesOpened: 0,
    keepsTaken: 0,
    scoopsCaught: 0,
    lampsLitEvents: 0,
    lampsComplete: 0,
    ballSaves: 0,
    drains: 0,
    maxSiegeLevel: 1,
  };
}

function recordEvents(stats, evs, g) {
  for (const e of evs) {
    if (e.kind === 'bumper') stats.bumpers++;
    else if (e.kind === 'sling') stats.slings++;
    else if (e.kind === 'target') stats.targets++;
    else if (e.kind === 'gateOpen') stats.gatesOpened++;
    else if (e.kind === 'keepTaken') stats.keepsTaken++;
    else if (e.kind === 'scoopCaught') stats.scoopsCaught++;
    else if (e.kind === 'lamp') stats.lampsLitEvents++;
    else if (e.kind === 'lampsComplete') stats.lampsComplete++;
    else if (e.kind === 'ballSaved') stats.ballSaves++;
    else if (e.kind === 'drain') stats.drains++;
  }
  if (g.siegeLevel > stats.maxSiegeLevel) stats.maxSiegeLevel = g.siegeLevel;
}

function sampleState(t, g) {
  return {
    t,
    phase: g.phase,
    score: g.score,
    ballNumber: g.ballNumber,
    ballsLeft: g.ballsLeft,
    siegeLevel: g.siegeLevel,
    bx: Math.round(g.ball.pos.x * 1000) / 1000,
    by: Math.round(g.ball.pos.y * 1000) / 1000,
    vx: Math.round(g.ball.vel.x * 1000) / 1000,
    vy: Math.round(g.ball.vel.y * 1000) / 1000,
  };
}

function finalizeResult(g, tableId, policy, agentId, ticks, actions, stats, stateSamples) {
  const finalSnapshot = {
    table: tableId,
    ticks,
    phase: g.phase,
    score: g.score,
    ballNumber: g.ballNumber,
    ballsLeft: g.ballsLeft,
    siegeLevel: g.siegeLevel,
    gateOpen: g.gateOpen,
    targetsDown: [...g.targetsDown],
    lampsLit: Array.from(g.lampsLit.values()).sort(),
    ball: {
      x: g.ball.pos.x,
      y: g.ball.pos.y,
      vx: g.ball.vel.x,
      vy: g.ball.vel.y,
    },
    stats,
    stateSamples,
  };
  const actionsJson = JSON.stringify(actions);
  const stateJson = JSON.stringify(finalSnapshot);
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit: UPSTREAM_COMMIT,
    table: tableId,
    ticks,
    score: g.score,
    actions_sha256: sha256(actionsJson),
    state_sha256: sha256(stateJson),
  });
  return {
    tableId,
    policy,
    agentId,
    ticks,
    capped: g.phase !== 'gameOver',
    phase: g.phase,
    final_score: g.score,
    balls_left: g.ballsLeft,
    ball_number: g.ballNumber,
    siege_level: g.siegeLevel,
    stats,
    actions,
    actions_sha256: sha256(actionsJson),
    state_sha256: sha256(stateJson),
    determinism_hash: sha256(detPayload),
  };
}

function runBaseline(tableId) {
  const g = createGame(tableId);
  const actions = [];
  let prev = { left: false, right: false, plunger: false };
  let holdTicks = 0;
  const stats = initStats();
  const stateSamples = [];

  let t = 0;
  for (; t < MAX_TICKS && g.phase !== 'gameOver'; t++) {
    let plunger = false;
    if (g.phase === 'ready') {
      if (holdTicks < BASELINE_PLUNGER_HOLD_TICKS) {
        plunger = true;
        holdTicks++;
      } else {
        plunger = false;
        holdTicks = 0;
      }
    } else {
      holdTicks = 0;
    }
    const inp = { left: false, right: false, plunger };
    if (inp.left !== prev.left || inp.right !== prev.right || inp.plunger !== prev.plunger) {
      actions.push({ t, left: inp.left, right: inp.right, plunger: inp.plunger });
      prev = inp;
    }
    const evs = stepGame(g, inp, DT);
    recordEvents(stats, evs, g);
    if (t % 300 === 0) stateSamples.push(sampleState(t, g));
  }
  return finalizeResult(g, tableId, 'baseline', 'baseline_no_flip_auto_plunge', t, actions, stats, stateSamples);
}

function runReactive(tableId) {
  const g = createGame(tableId);
  const actions = [];
  let prev = { left: false, right: false, plunger: false };
  let holdTicks = 0;
  let flipLeftHold = 0;
  let flipRightHold = 0;
  const stats = initStats();
  const stateSamples = [];

  let t = 0;
  for (; t < MAX_TICKS && g.phase !== 'gameOver'; t++) {
    let plunger = false;
    if (g.phase === 'ready') {
      if (holdTicks < BASELINE_PLUNGER_HOLD_TICKS) {
        plunger = true;
        holdTicks++;
      } else {
        plunger = false;
        holdTicks = 0;
      }
    } else {
      holdTicks = 0;
    }

    const r = reactiveFlipperInput(g);
    if (r.left && flipLeftHold === 0) flipLeftHold = 8;
    if (r.right && flipRightHold === 0) flipRightHold = 8;
    const left = flipLeftHold > 0;
    const right = flipRightHold > 0;
    if (flipLeftHold > 0) flipLeftHold--;
    if (flipRightHold > 0) flipRightHold--;

    const inp = { left, right, plunger };
    if (inp.left !== prev.left || inp.right !== prev.right || inp.plunger !== prev.plunger) {
      actions.push({ t, left: inp.left, right: inp.right, plunger: inp.plunger });
      prev = inp;
    }
    const evs = stepGame(g, inp, DT);
    recordEvents(stats, evs, g);
    if (t % 300 === 0) stateSamples.push(sampleState(t, g));
  }
  return finalizeResult(g, tableId, 'reactive', 'baseline_reactive_flipper', t, actions, stats, stateSamples);
}

function runTas(tableId) {
  const g = createGame(tableId);
  const actions = [];
  let prev = { left: false, right: false, plunger: false };
  const stats = initStats();
  const stateSamples = [];

  const lp = g.table.pivots.left;
  const rp = g.table.pivots.right;
  const centerX = (lp.x + rp.x) * 0.5;
  const py = lp.y;

  const plan = [];
  let planCooldown = 0;

  function chooseBestPlungerHold(gRef) {
    const snap = saveState(gRef);
    const candidates = [18, 26, 34, 42, 50, 58, 66];
    const horizon = 360;
    let bestHold = 50;
    let bestVal = -Infinity;

    const baseScore = snap.score;
    const baseLevel = snap.siegeLevel;
    const baseBallsLeft = snap.ballsLeft;
    const baseSaveSpent = snap.saveSpent;
    const baseGateOpen = snap.gateOpen;
    const baseTargetsCount = snap.targetsDown.filter(Boolean).length;
    const baseLampsCount = snap.lampsLit.length;

    for (const hold of candidates) {
      restoreState(gRef, snap);
      let alive = 0;
      let maxScore = baseScore;
      let keepsDelta = 0;
      let flipL = 0;
      let flipR = 0;
      for (let k = 0; k < horizon && gRef.phase !== 'gameOver'; k++) {
        let plunger = false;
        if (k < hold && gRef.phase === 'ready') plunger = true;
        const r = reactiveFlipperInput(gRef);
        if (r.left && flipL === 0) flipL = 8;
        if (r.right && flipR === 0) flipR = 8;
        const inp = { left: flipL > 0, right: flipR > 0, plunger };
        if (flipL > 0) flipL--;
        if (flipR > 0) flipR--;
        const evs = stepGame(gRef, inp, DT);
        for (const e of evs) if (e.kind === 'keepTaken') keepsDelta++;
        if (gRef.score > maxScore) maxScore = gRef.score;
        if (gRef.ballsLeft === baseBallsLeft && gRef.phase === 'playing') alive++;
        if (gRef.ballsLeft < baseBallsLeft) break;
        if (k > 8 && gRef.ball.pos.y < 1050 && !gRef.scoopHold && gRef.ball.vel.y < -400 && Math.abs(gRef.ball.vel.y) > 0) alive += 0;
      }
      const val = evaluateRolloutValue(
        gRef, baseScore, baseLevel, baseBallsLeft, baseSaveSpent,
        baseGateOpen, baseTargetsCount, baseLampsCount, alive, maxScore, keepsDelta
      );
      if (val > bestVal) {
        bestVal = val;
        bestHold = hold;
      }
    }
    restoreState(gRef, snap);
    return bestHold;
  }

  function chooseBestFlipperPlan(gRef) {
    const snap = saveState(gRef);
    const bx = snap.ball.pos.x;
    const leftDist = Math.abs(bx - (lp.x + 65));
    const rightDist = Math.abs(bx - (rp.x - 65));
    const nearCenter = Math.abs(bx - centerX) < 75;

    let sides = [];
    if (nearCenter) sides = ['both', 'left', 'right'];
    else if (leftDist < rightDist) sides = ['left', 'both'];
    else sides = ['right', 'both'];

    const delays = [0, 2, 4, 6, 9, 12, 16];
    const holds = [6, 12];
    const horizon = 180;

    const baseScore = snap.score;
    const baseLevel = snap.siegeLevel;
    const baseBallsLeft = snap.ballsLeft;
    const baseSaveSpent = snap.saveSpent;
    const baseGateOpen = snap.gateOpen;
    const baseTargetsCount = snap.targetsDown.filter(Boolean).length;
    const baseLampsCount = snap.lampsLit.length;

    let bestPlan = { side: 'none', delay: 0, hold: 6 };
    let bestVal = -Infinity;

    const candidates = [{ side: 'none', delay: 0, hold: 6 }];
    for (const side of sides) {
      for (const delay of delays) {
        for (const hold of holds) {
          candidates.push({ side, delay, hold });
        }
      }
    }

    for (const cand of candidates) {
      restoreState(gRef, snap);
      let alive = 0;
      let maxScore = baseScore;
      let keepsDelta = 0;
      let flipL = 0;
      let flipR = 0;
      const windowEnd = cand.delay + cand.hold;

      for (let k = 0; k < horizon && gRef.phase !== 'gameOver'; k++) {
        let left = false;
        let right = false;
        if (k >= cand.delay && k < windowEnd) {
          left = cand.side === 'left' || cand.side === 'both';
          right = cand.side === 'right' || cand.side === 'both';
        } else if (k >= windowEnd + 4) {
          const r = reactiveFlipperInput(gRef);
          if (r.left && flipL === 0) flipL = 8;
          if (r.right && flipR === 0) flipR = 8;
          left = flipL > 0;
          right = flipR > 0;
          if (flipL > 0) flipL--;
          if (flipR > 0) flipR--;
        }
        const evs = stepGame(gRef, { left, right, plunger: false }, DT);
        for (const e of evs) if (e.kind === 'keepTaken') keepsDelta++;
        if (gRef.score > maxScore) maxScore = gRef.score;
        if (gRef.ballsLeft === baseBallsLeft && gRef.phase === 'playing') alive++;
        if (gRef.ballsLeft < baseBallsLeft) break;
        if (k > 8 && gRef.ball.pos.y < 1050 && !gRef.scoopHold && gRef.ball.vel.y < -400 && Math.abs(gRef.ball.vel.y) > 0) alive += 0;
      }

      const val = evaluateRolloutValue(
        gRef, baseScore, baseLevel, baseBallsLeft, baseSaveSpent,
        baseGateOpen, baseTargetsCount, baseLampsCount, alive, maxScore, keepsDelta
      );
      if (val > bestVal) {
        bestVal = val;
        bestPlan = cand;
      }
    }
    restoreState(gRef, snap);
    const out = [];
    if (bestPlan.side === 'none') {
      for (let i = 0; i < 6; i++) out.push({ left: false, right: false, plunger: false });
    } else {
      for (let i = 0; i < bestPlan.delay; i++) out.push({ left: false, right: false, plunger: false });
      for (let i = 0; i < bestPlan.hold; i++) {
        out.push({
          left: bestPlan.side === 'left' || bestPlan.side === 'both',
          right: bestPlan.side === 'right' || bestPlan.side === 'both',
          plunger: false,
        });
      }
    }
    return out;
  }

  let t = 0;
  for (; t < MAX_TICKS && g.phase !== 'gameOver'; t++) {
    if (g.phase === 'ready' && plan.length === 0) {
      const hold = chooseBestPlungerHold(g);
      for (let i = 0; i < hold; i++) plan.push({ left: false, right: false, plunger: true });
      plan.push({ left: false, right: false, plunger: false });
    }

    if (
      g.phase === 'playing' &&
      plan.length === 0 &&
      planCooldown <= 0 &&
      g.ball.pos.y > py - 240 &&
      g.ball.pos.y < py + 110 &&
      g.ball.vel.y > -200 &&
      g.ball.pos.x < g.table.laneX - 20
    ) {
      const seq = chooseBestFlipperPlan(g);
      for (const s of seq) plan.push(s);
      planCooldown = Math.max(8, Math.floor(seq.length * 0.65));
    }

    if (planCooldown > 0) planCooldown--;

    const inp = plan.length > 0 ? plan.shift() : { left: false, right: false, plunger: false };
    if (inp.left !== prev.left || inp.right !== prev.right || inp.plunger !== prev.plunger) {
      actions.push({ t, left: inp.left, right: inp.right, plunger: inp.plunger });
      prev = inp;
    }

    const evs = stepGame(g, inp, DT);
    recordEvents(stats, evs, g);
    if (t % 300 === 0) stateSamples.push(sampleState(t, g));
  }
  return finalizeResult(g, tableId, 'tas', 'tas_flipper_timing_search', t, actions, stats, stateSamples);
}

function replayActions(tableId, actions, totalTicks) {
  const g = createGame(tableId);
  const stats = initStats();
  const stateSamples = [];
  let idx = 0;
  let cur = { left: false, right: false, plunger: false };
  let t = 0;
  for (; t < totalTicks && g.phase !== 'gameOver'; t++) {
    while (idx < actions.length && actions[idx].t === t) {
      cur = {
        left: Boolean(actions[idx].left),
        right: Boolean(actions[idx].right),
        plunger: Boolean(actions[idx].plunger),
      };
      idx++;
    }
    const evs = stepGame(g, cur, DT);
    recordEvents(stats, evs, g);
    if (t % 300 === 0) stateSamples.push(sampleState(t, g));
  }
  return finalizeResult(g, tableId, 'replay', 'independent_action_replay', t, actions, stats, stateSamples);
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: LICENSE,
  node_version: process.version,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks: MAX_TICKS,
  balls_per_game: BALLS_PER_GAME,
  plunger_charge_time_s: PLUNGER_CHARGE_TIME,
  flipper_length: FLIPPER_LENGTH,
  tables: TABLES_TO_RUN,
  runs: [],
};

for (const tableId of TABLES_TO_RUN) {
  const runners = [
    { name: 'baseline', fn: runBaseline },
    { name: 'reactive', fn: runReactive },
    { name: 'tas', fn: runTas },
  ];

  for (const r of runners) {
    const t0 = Date.now();
    const run1 = r.fn(tableId);
    const t1 = Date.now();
    console.error(`[${tableId}/${r.name}] run1 done: score=${run1.final_score} ticks=${run1.ticks} phase=${run1.phase} keeps=${run1.stats.keepsTaken} gates=${run1.stats.gatesOpened} level=${run1.stats.maxSiegeLevel} ms=${t1-t0}`);
    const run2 = r.fn(tableId);
    const t2 = Date.now();
    const replay = replayActions(tableId, run1.actions, run1.ticks);

    const doubleMatch =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.state_sha256 === run2.state_sha256 &&
      run1.final_score === run2.final_score &&
      run1.ticks === run2.ticks &&
      run1.actions.length === run2.actions.length;

    const replayMatch =
      run1.determinism_hash === replay.determinism_hash &&
      run1.state_sha256 === replay.state_sha256 &&
      run1.final_score === replay.final_score &&
      run1.ticks === replay.ticks;

    if (!doubleMatch || !replayMatch) {
      throw new Error(
        `Determinism check FAILED for ${tableId}/${r.name}: doubleMatch=${doubleMatch}, replayMatch=${replayMatch}`
      );
    }

    const levelId = `${tableId}_${r.name}`;
    const filename = `${GAME_ID}_${levelId}.json`;
    const record = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      rng_seed: 0,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run1.actions,
      final_score: run1.final_score,
      frames_or_moves: run1.ticks,
      metric_label: 'pinball_score (higher_is_better)',
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: run1.agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: `ArsalanRC/siege headless TS table=${tableId} policy=${r.name} 60Hz (max_ticks=${MAX_TICKS}, balls=${BALLS_PER_GAME}, phase=${run1.phase}, capped=${run1.capped}). Double-run & independent action-replay verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        table: tableId,
        policy: r.name,
        phase: run1.phase,
        capped: run1.capped,
        balls_left: run1.balls_left,
        ball_number: run1.ball_number,
        siege_level: run1.siege_level,
        max_siege_level: run1.stats.maxSiegeLevel,
        keeps_taken: run1.stats.keepsTaken,
        gates_opened: run1.stats.gatesOpened,
        targets_hit: run1.stats.targets,
        bumpers_hit: run1.stats.bumpers,
        slings_hit: run1.stats.slings,
        scoops_caught: run1.stats.scoopsCaught,
        lamps_hit: run1.stats.lampsLitEvents,
        lamps_complete: run1.stats.lampsComplete,
        ball_saves: run1.stats.ballSaves,
        drains: run1.stats.drains,
        action_changes: run1.actions.length,
        actions_sha256: run1.actions_sha256,
        state_sha256: run1.state_sha256,
        run1_ms: t1 - t0,
        run2_ms: t2 - t1,
        independent_replay_verified: replayMatch,
      },
    };
    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(record, null, 2) + '\n');

    const row = {
      file: filename,
      table: tableId,
      level_id: levelId,
      policy: r.name,
      agent_id: run1.agentId,
      final_score: run1.final_score,
      frames_or_moves: run1.ticks,
      phase: run1.phase,
      capped: run1.capped,
      max_siege_level: run1.stats.maxSiegeLevel,
      keeps_taken: run1.stats.keepsTaken,
      gates_opened: run1.stats.gatesOpened,
      targets_hit: run1.stats.targets,
      bumpers_hit: run1.stats.bumpers,
      scoops_caught: run1.stats.scoopsCaught,
      lamps_complete: run1.stats.lampsComplete,
      action_changes: run1.actions.length,
      determinism_hash: run1.determinism_hash,
      actions_sha256: run1.actions_sha256,
      state_sha256: run1.state_sha256,
      verified_double_run: true,
      independent_replay_verified: true,
      elapsed_ms: t2 - t0,
    };
    summary.runs.push(row);
    console.log(JSON.stringify(row));
  }
}

if (summaryOut) {
  fs.mkdirSync(path.dirname(summaryOut), { recursive: true });
  fs.writeFileSync(summaryOut, JSON.stringify(summary, null, 2) + '\n');
}
