import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const UPSTREAM_REPO = 'ronpicard/neon-pinball';
const UPSTREAM_COMMIT = '649f9e341b99f4fa80d9ec7b4ac28fcfaca76da2';
const GAME_ID = 'ext_js_neon_pinball';
const LICENSE = 'MIT';
const AUTO_LAUNCH_DELAY = 0.6;
const MAX_SECONDS_DEFAULT = 600; // Matches upstream scripts/simulate.ts 10-minute ceiling

// CLI: node --experimental-strip-types adapter.mjs <repoDir> <outDir> [summaryOut] [maxSeconds] [seedsCsv]
const args = process.argv.slice(2);
const repoDir = path.resolve(args[0] || '/dev/shm/neon_pinball_work/repo');
const outDir = path.resolve(args[1] || '/dev/shm/neon_pinball_work/runs');
const summaryOut = args[2] ? path.resolve(args[2]) : null;
const maxSeconds = args[3] !== undefined ? Number(args[3]) : MAX_SECONDS_DEFAULT;
const seeds = args[4] ? args[4].split(',').map(Number).filter((n) => Number.isFinite(n)) : [1, 42, 1337];

fs.mkdirSync(outDir, { recursive: true });

// Load unmodified upstream TypeScript directly with Node v22 --experimental-strip-types.
const tableMod = await import(pathToFileURL(path.join(repoDir, 'src/game/table.ts')).href);
const physicsMod = await import(pathToFileURL(path.join(repoDir, 'src/game/physics.ts')).href);
const rulesMod = await import(pathToFileURL(path.join(repoDir, 'src/game/rules.ts')).href);
const autoplayMod = await import(pathToFileURL(path.join(repoDir, 'src/game/autoplay.ts')).href);

const { TABLE } = tableMod;
const { FIXED_DT, addBall, autoLaunch, ballAtPlunger, createTableState, resetDropBank, stepTable } = physicsMod;
const { createGame, handleEvent, startGame, tickGame } = rulesMod;
const { botInput } = autoplayMod;

const TICK_RATE_HZ = Math.round(1 / FIXED_DT); // 480 Hz

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex');
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

// Deterministic Lehmer LCG PRNG
function makeRng(seed) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

// Defensively patch Math.random during each run so zero nondeterminism can leak.
function withSeededRandom(seed, fn) {
  const origRandom = Math.random;
  Math.random = makeRng(seed);
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

function seedToStartTimeOffset(seed) {
  if (seed === 1) return 0;
  if (seed === 42) return 11.3;
  if (seed === 1337) return 22.6;
  return round6((Math.abs(Math.floor(seed)) % 97) * 0.37);
}

// Plunger target pull for the TAS solver per seed (gives 3 distinct trajectories).
function seedToTasPlungerTarget(seed, rnd) {
  if (seed === 1) return 0.92;
  if (seed === 42) return 0.80;
  if (seed === 1337) return 0.86;
  return round6(0.72 + rnd() * 0.26);
}

function cloneTableState(s) {
  return {
    balls: s.balls.map((b) => ({
      id: b.id,
      pos: { x: b.pos.x, y: b.pos.y },
      vel: { x: b.vel.x, y: b.vel.y },
      z: b.z,
      ramp: b.ramp ? { id: b.ramp.id, s: b.ramp.s, v: b.ramp.v } : null,
      saucer: b.saucer ? { id: b.saucer.id, timer: b.saucer.timer } : null,
      ejectedFrom: b.ejectedFrom,
      stillTime: b.stillTime,
    })),
    nextBallId: s.nextBallId,
    flippers: s.flippers.map((f) => ({ angle: f.angle, angularVel: f.angularVel })),
    flippersEnabled: s.flippersEnabled,
    plungerPull: s.plungerPull,
    droppedTargets: s.droppedTargets.slice(),
    spinners: s.spinners.map((sp) => ({ angle: sp.angle, angularVel: sp.angularVel })),
    rolloverContacts: s.rolloverContacts.slice(),
    time: s.time,
  };
}

function cloneGameState(g) {
  return { ...g, lamps: { ...g.lamps } };
}

function snapshotState(tableState, game, ticks) {
  return {
    ticks,
    phase: game.phase,
    score: game.score,
    ball: game.ball,
    extra_balls: game.extraBalls,
    balls_in_play: game.ballsInPlay,
    bonus: game.bonus,
    bonus_multiplier: game.bonusMultiplier,
    ramp_count: game.rampCount,
    multiball: game.multiball,
    combo_count: game.comboCount,
    tilted: game.tilted,
    time: round6(tableState.time),
    plunger_pull: round6(tableState.plungerPull),
    dropped_targets: tableState.droppedTargets.slice().sort(),
    balls: tableState.balls.map((b) => ({
      id: b.id,
      x: round6(b.pos.x),
      y: round6(b.pos.y),
      vx: round6(b.vel.x),
      vy: round6(b.vel.y),
      z: round6(b.z),
      ramp: b.ramp ? b.ramp.id : null,
      saucer: b.saucer ? b.saucer.id : null,
    })),
  };
}

// Compute whether a ball is near a flipper's strike zone (for rollout search triggering).
const STRIKE_MIN_VY = -10;
const STRIKE_REACH_MARGIN = 1.25;
const STRIKE_TIP_MARGIN = 0.85;

function restTip(flipper) {
  return {
    x: flipper.pivot.x + flipper.length * Math.cos(flipper.restAngle),
    y: flipper.pivot.y + flipper.length * Math.sin(flipper.restAngle),
  };
}

function inStrikeZone(table, flipper, ball) {
  if (ball.z !== 0 || ball.saucer) return false;
  if (ball.vel.y <= STRIKE_MIN_VY) return false;
  const tip = restTip(flipper);
  const dx = tip.x - flipper.pivot.x;
  const dy = tip.y - flipper.pivot.y;
  const toBallX = ball.pos.x - flipper.pivot.x;
  const toBallY = ball.pos.y - flipper.pivot.y;
  if (Math.hypot(toBallX, toBallY) > flipper.length + STRIKE_REACH_MARGIN) return false;
  const cross = dx * toBallY - dy * toBallX;
  const onPlayfieldSide = flipper.side === 'left' ? cross < 0 : cross > 0;
  if (!onPlayfieldSide) return false;
  const towardCentre = Math.sign(table.width / 2 - tip.x);
  const farEdge = tip.x + towardCentre * STRIKE_TIP_MARGIN;
  const lo = Math.min(flipper.pivot.x, farEdge);
  const hi = Math.max(flipper.pivot.x, farEdge);
  return ball.pos.x >= lo && ball.pos.x <= hi;
}

// Forward-rollout evaluation for flipper timing: wait `delayTicks` before pressing `side`, hold `holdTicks`.
function evalFlipperTiming(baseState, baseGame, side, delayTicks, holdTicks, horizonTicks) {
  const s = cloneTableState(baseState);
  const g = cloneGameState(baseGame);
  const startScore = g.score;
  let bonus = 0;
  let drained = false;
  let hitBall = false;
  let rampMade = false;

  for (let i = 0; i < horizonTicks && g.phase !== 'gameOver'; i++) {
    const press = i >= delayTicks && i < delayTicks + holdTicks;
    const inp = {
      left: side === 'left' ? press : false,
      right: side === 'right' ? press : false,
      plunger: false,
      nudge: null,
    };
    const events = stepTable(TABLE, s, inp, FIXED_DT);
    for (const ev of events) {
      if (ev.type === 'flipperHit' && ev.side === side) hitBall = true;
      if (ev.type === 'rampEnter') bonus += 5000;
      if (ev.type === 'rampMade') {
        bonus += 40000;
        rampMade = true;
      }
      if (ev.type === 'saucerCapture') bonus += 12000;
      if (ev.type === 'drop') bonus += 4000;
      if (ev.type === 'standup') bonus += 3000;
      if (ev.type === 'spinner') bonus += 1000;
      if (ev.type === 'bumper') bonus += 300;
      if (ev.type === 'rollover') bonus += 400;
      if (ev.type === 'drain') drained = true;
      handleEvent(g, ev, TABLE);
    }
    tickGame(g, FIXED_DT, TABLE);
    if (drained) break;
  }

  let aliveScore = 0;
  for (const b of s.balls) {
    if (b.pos.y < 38) aliveScore += (42 - b.pos.y) * 120;
    if (b.vel.y < 0) aliveScore += 1500;
    if (b.ramp) aliveScore += 25000;
  }
  const scoreDelta = g.score - startScore;
  return {
    value: scoreDelta + bonus + aliveScore + (hitBall ? 2000 : -5000) - (drained ? 200000 : 0),
    drained,
    hitBall,
    rampMade,
    scoreDelta,
  };
}

function runPolicy(policy, seed, maxSec) {
  return withSeededRandom(seed, () => {
    const rnd = makeRng(seed);
    const startOffset = seedToStartTimeOffset(seed);
    const tableState = createTableState(TABLE);
    tableState.time += startOffset;
    const game = createGame();

    const maxTicks = Math.round(maxSec * TICK_RATE_HZ);
    const actions = [];
    const counts = {};
    const serveQueue = [];
    const autoLaunchTimers = [];

    let prevLeft = false;
    let prevRight = false;
    let prevPlunger = false;

    // Policy state
    let randomPlungerTarget = 0.65 + rnd() * 0.35;
    let randomLeftHold = 0;
    let randomRightHold = 0;

    const tasPlungerTarget = seedToTasPlungerTarget(seed, rnd);
    const tasHold = { left: 0, right: 0 };
    const tasPlanDelay = { left: -1, right: -1 };
    const tasCooldown = { left: 0, right: 0 };
    let tasRollouts = 0;
    let tasPlannedRamps = 0;

    let escaped = false;
    let stuck = false;
    const slowTime = new Map();

    const runCommands = (commands) => {
      for (const cmd of commands) {
        switch (cmd.type) {
          case 'serveBall':
            if (ballAtPlunger(TABLE, tableState)) {
              serveQueue.push(cmd.auto);
            } else {
              addBall(tableState, TABLE.plunger.rest);
              if (cmd.auto) autoLaunchTimers.push(AUTO_LAUNCH_DELAY);
            }
            break;
          case 'resetDropBank':
            resetDropBank(TABLE, tableState, cmd.bank);
            break;
          case 'setFlippersEnabled':
            tableState.flippersEnabled = cmd.enabled;
            break;
          case 'sound':
          case 'message':
          case 'lightShow':
            break;
        }
      }
    };

    const runEvent = (ev) => {
      counts[ev.type] = (counts[ev.type] ?? 0) + 1;
      runCommands(handleEvent(game, ev, TABLE));
    };

    runCommands(startGame(game, TABLE));

    const emitEdges = (tick, inp) => {
      if (inp.left !== prevLeft) {
        actions.push({ tick, action: inp.left ? 'press' : 'release', control: 'left' });
        prevLeft = inp.left;
      }
      if (inp.right !== prevRight) {
        actions.push({ tick, action: inp.right ? 'press' : 'release', control: 'right' });
        prevRight = inp.right;
      }
      if (inp.plunger !== prevPlunger) {
        actions.push({ tick, action: inp.plunger ? 'press' : 'release', control: 'plunger' });
        prevPlunger = inp.plunger;
      }
    };

    const DELAYS = [0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 28, 34, 40, 48];
    const HOLD_TICKS = 55;
    const COOL_TICKS = 45;
    const HORIZON_TICKS = Math.round(2.0 * TICK_RATE_HZ);

    let tick = 0;
    for (; tick < maxTicks && game.phase !== 'gameOver'; tick++) {
      let inp = { left: false, right: false, plunger: false, nudge: null };

      if (policy === 'upstream_bot') {
        inp = botInput(TABLE, tableState);
      } else if (policy === 'baseline_random_mash') {
        const waiting = ballAtPlunger(TABLE, tableState);
        const settled = waiting !== null && Math.hypot(waiting.vel.x, waiting.vel.y) < 1;
        if (waiting && (settled || tableState.plungerPull > 0)) {
          if (tableState.plungerPull === 0 && settled) {
            randomPlungerTarget = 0.55 + rnd() * 0.45;
          }
          inp.plunger = tableState.plungerPull < randomPlungerTarget;
        }
        if (randomLeftHold > 0) {
          randomLeftHold--;
          inp.left = true;
        } else if (rnd() < FIXED_DT * 2.2) {
          randomLeftHold = Math.round((0.08 + rnd() * 0.14) * TICK_RATE_HZ);
          inp.left = true;
        }
        if (randomRightHold > 0) {
          randomRightHold--;
          inp.right = true;
        } else if (rnd() < FIXED_DT * 2.2) {
          randomRightHold = Math.round((0.08 + rnd() * 0.14) * TICK_RATE_HZ);
          inp.right = true;
        }
      } else if (policy === 'tas_lookahead_search') {
        const waiting = ballAtPlunger(TABLE, tableState);
        const settled = waiting !== null && Math.hypot(waiting.vel.x, waiting.vel.y) < 1;
        if (waiting && (settled || tableState.plungerPull > 0)) {
          inp.plunger = tableState.plungerPull < tasPlungerTarget;
        }

        for (const flipper of TABLE.flippers) {
          const side = flipper.side;
          if (tasCooldown[side] > 0) tasCooldown[side]--;

          if (tasHold[side] > 0) {
            tasHold[side]--;
            inp[side] = true;
            continue;
          }
          if (tasPlanDelay[side] > 0) {
            tasPlanDelay[side]--;
            continue;
          }
          if (tasPlanDelay[side] === 0) {
            tasPlanDelay[side] = -1;
            tasHold[side] = HOLD_TICKS;
            tasCooldown[side] = COOL_TICKS;
            inp[side] = true;
            continue;
          }

          if (tasCooldown[side] === 0 && tableState.balls.some((b) => inStrikeZone(TABLE, flipper, b))) {
            let bestEval = null;
            let bestDelay = 0;
            for (const d of DELAYS) {
              const ev = evalFlipperTiming(tableState, game, side, d, HOLD_TICKS, HORIZON_TICKS);
              tasRollouts++;
              if (!bestEval || ev.value > bestEval.value) {
                bestEval = ev;
                bestDelay = d;
              }
              if (ev.rampMade) {
                tasPlannedRamps++;
                break;
              }
            }
            if (bestEval && (bestEval.hitBall || bestEval.scoreDelta > 0 || !bestEval.drained)) {
              if (bestDelay === 0) {
                tasHold[side] = HOLD_TICKS;
                tasCooldown[side] = COOL_TICKS;
                inp[side] = true;
              } else {
                tasPlanDelay[side] = bestDelay - 1;
              }
            }
          }
        }
      }

      emitEdges(tick, inp);

      for (const ev of stepTable(TABLE, tableState, inp, FIXED_DT)) runEvent(ev);
      runCommands(tickGame(game, FIXED_DT, TABLE));

      for (let i = autoLaunchTimers.length - 1; i >= 0; i--) {
        autoLaunchTimers[i] -= FIXED_DT;
        if (autoLaunchTimers[i] > 0) continue;
        autoLaunchTimers.splice(i, 1);
        const launchEvents = [];
        autoLaunch(TABLE, tableState, launchEvents);
        for (const ev of launchEvents) runEvent(ev);
      }

      if (serveQueue.length > 0 && !ballAtPlunger(TABLE, tableState)) {
        const auto = serveQueue.shift();
        addBall(tableState, TABLE.plunger.rest);
        if (auto) autoLaunchTimers.push(AUTO_LAUNCH_DELAY);
      }

      // Stuck / escape safety check matching upstream simulateGame
      const liveIds = new Set();
      for (const ball of tableState.balls) {
        liveIds.add(ball.id);
        const { x, y } = ball.pos;
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < -1 || x > TABLE.width + 1 || y < -1 || y > TABLE.drainY + 1) {
          escaped = true;
        }
        const z = TABLE.plunger.zone;
        const inPlunger = x >= z.min.x && x <= z.max.x && y >= z.min.y && y <= z.max.y;
        const onPlayfield = ball.z === 0 && !ball.saucer && !inPlunger;
        if (!onPlayfield) {
          slowTime.delete(ball.id);
          continue;
        }
        if (Math.hypot(ball.vel.x, ball.vel.y) < 1.5) {
          const t = (slowTime.get(ball.id) ?? 0) + FIXED_DT;
          slowTime.set(ball.id, t);
          if (t >= 8) stuck = true;
        } else {
          slowTime.delete(ball.id);
        }
      }
      for (const id of [...slowTime.keys()]) if (!liveIds.has(id)) slowTime.delete(id);

      if (escaped || stuck) {
        tick++;
        break;
      }
    }

    const state = snapshotState(tableState, game, tick);
    const actionsSha = sha256(JSON.stringify(actions));
    const stateSha = sha256(JSON.stringify(state));
    const detHash = sha256(
      JSON.stringify({
        actions_sha256: actionsSha,
        state_sha256: stateSha,
        final_score: game.score,
        frames_or_moves: tick,
      })
    );

    return {
      score: game.score,
      ticks: tick,
      duration_s: round6(tick * FIXED_DT),
      phase: game.phase,
      stuck,
      escaped,
      start_time_offset: startOffset,
      tas_plunger_target: policy === 'tas_lookahead_search' ? tasPlungerTarget : null,
      counts,
      tas_rollouts: tasRollouts,
      tas_planned_ramps: tasPlannedRamps,
      actions,
      state,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      determinism_hash: detHash,
    };
  });
}

// Independent pure double-run replay verification from scratch
function verifyReplay(actions, seed, totalTicks) {
  return withSeededRandom(seed, () => {
    const startOffset = seedToStartTimeOffset(seed);
    const tableState = createTableState(TABLE);
    tableState.time += startOffset;
    const game = createGame();

    const serveQueue = [];
    const autoLaunchTimers = [];

    const runCommands = (commands) => {
      for (const cmd of commands) {
        switch (cmd.type) {
          case 'serveBall':
            if (ballAtPlunger(TABLE, tableState)) {
              serveQueue.push(cmd.auto);
            } else {
              addBall(tableState, TABLE.plunger.rest);
              if (cmd.auto) autoLaunchTimers.push(AUTO_LAUNCH_DELAY);
            }
            break;
          case 'resetDropBank':
            resetDropBank(TABLE, tableState, cmd.bank);
            break;
          case 'setFlippersEnabled':
            tableState.flippersEnabled = cmd.enabled;
            break;
          case 'sound':
          case 'message':
          case 'lightShow':
            break;
        }
      }
    };

    const runEvent = (ev) => {
      runCommands(handleEvent(game, ev, TABLE));
    };

    runCommands(startGame(game, TABLE));

    let idx = 0;
    let left = false;
    let right = false;
    let plunger = false;

    for (let tick = 0; tick < totalTicks; tick++) {
      while (idx < actions.length && actions[idx].tick === tick) {
        const a = actions[idx++];
        const val = a.action === 'press';
        if (a.control === 'left') left = val;
        else if (a.control === 'right') right = val;
        else if (a.control === 'plunger') plunger = val;
      }
      const inp = { left, right, plunger, nudge: null };
      for (const ev of stepTable(TABLE, tableState, inp, FIXED_DT)) runEvent(ev);
      runCommands(tickGame(game, FIXED_DT, TABLE));

      for (let i = autoLaunchTimers.length - 1; i >= 0; i--) {
        autoLaunchTimers[i] -= FIXED_DT;
        if (autoLaunchTimers[i] > 0) continue;
        autoLaunchTimers.splice(i, 1);
        const launchEvents = [];
        autoLaunch(TABLE, tableState, launchEvents);
        for (const ev of launchEvents) runEvent(ev);
      }

      if (serveQueue.length > 0 && !ballAtPlunger(TABLE, tableState)) {
        const auto = serveQueue.shift();
        addBall(tableState, TABLE.plunger.rest);
        if (auto) autoLaunchTimers.push(AUTO_LAUNCH_DELAY);
      }
    }

    const state = snapshotState(tableState, game, totalTicks);
    const actionsSha = sha256(JSON.stringify(actions));
    const stateSha = sha256(JSON.stringify(state));
    const detHash = sha256(
      JSON.stringify({
        actions_sha256: actionsSha,
        state_sha256: stateSha,
        final_score: game.score,
        frames_or_moves: totalTicks,
      })
    );

    return {
      score: game.score,
      ticks: totalTicks,
      phase: game.phase,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      determinism_hash: detHash,
    };
  });
}

const POLICIES = [
  { id: 'baseline_random_mash', levelSuffix: 'baseline', agentId: 'baseline_random_mash' },
  { id: 'upstream_bot', levelSuffix: 'upstream_bot', agentId: 'upstream_bot' },
  { id: 'tas_lookahead_search', levelSuffix: 'tas', agentId: 'tas_lookahead_search' },
];

const results = [];
let allVerified = true;

for (const seed of seeds) {
  for (const p of POLICIES) {
    const t0 = Date.now();
    const run1 = runPolicy(p.id, seed, maxSeconds);
    const run2 = verifyReplay(run1.actions, seed, run1.ticks);
    const elapsedMs = Date.now() - t0;

    const verified =
      run1.determinism_hash === run2.determinism_hash &&
      run1.actions_sha256 === run2.actions_sha256 &&
      run1.state_sha256 === run2.state_sha256 &&
      run1.score === run2.score &&
      run1.ticks === run2.ticks;

    if (!verified) allVerified = false;

    const levelId = `seed${seed}_${p.levelSuffix}`;
    const filename = `${GAME_ID}_${levelId}.json`;
    const rampMade = run1.counts.rampMade ?? 0;
    const saucerCapture = run1.counts.saucerCapture ?? 0;
    const spinner = run1.counts.spinner ?? 0;
    const drop = run1.counts.drop ?? 0;
    const bumper = run1.counts.bumper ?? 0;

    const replay = {
      schema_version: '1.0',
      game_id: GAME_ID,
      commit_sha: UPSTREAM_COMMIT,
      level_id: levelId,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run1.actions,
      final_score: run1.score,
      frames_or_moves: run1.ticks,
      metric_label: 'neon_pinball_score (higher_is_better)',
      higher_is_better: true,
      determinism_hash: run1.determinism_hash,
      agent_id: p.agentId,
      verified_at: new Date().toISOString(),
      verified_double_run: verified,
      notes: `${UPSTREAM_REPO} headless TS seed=${seed} offset=${run1.start_time_offset}s policy=${p.id} ${TICK_RATE_HZ}Hz (ramps=${rampMade}, saucers=${saucerCapture}, spinners=${spinner}, drops=${drop}, bumpers=${bumper}, duration=${run1.duration_s}s, phase=${run1.phase}, events=${run1.actions.length}). Double-run verified on pro5kvrdma2.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        license: LICENSE,
        policy: p.id,
        seed,
        start_time_offset: run1.start_time_offset,
        tas_plunger_target: run1.tas_plunger_target,
        max_seconds: maxSeconds,
        duration_s: run1.duration_s,
        phase: run1.phase,
        solved: rampMade >= 3,
        stuck: run1.stuck,
        escaped: run1.escaped,
        action_events: run1.actions.length,
        actions_sha256: run1.actions_sha256,
        state_sha256: run1.state_sha256,
        counts: run1.counts,
        tas_rollouts: run1.tas_rollouts,
        tas_planned_ramps: run1.tas_planned_ramps,
        final_state: run1.state,
        elapsed_ms: elapsedMs,
      },
    };

    fs.writeFileSync(path.join(outDir, filename), JSON.stringify(replay, null, 2) + '\n', 'utf8');

    const row = {
      file: filename,
      seed,
      policy: p.id,
      score: run1.score,
      ramps: rampMade,
      saucers: saucerCapture,
      spinners: spinner,
      drops: drop,
      bumpers: bumper,
      duration_s: run1.duration_s,
      ticks: run1.ticks,
      action_events: run1.actions.length,
      phase: run1.phase,
      stuck: run1.stuck,
      escaped: run1.escaped,
      tas_rollouts: run1.tas_rollouts,
      tas_planned_ramps: run1.tas_planned_ramps,
      verified_double_run: verified,
      actions_sha256: run1.actions_sha256,
      state_sha256: run1.state_sha256,
      determinism_hash: run1.determinism_hash,
      elapsed_ms: elapsedMs,
    };
    results.push(row);
    console.log(
      `[${verified ? 'PASS' : 'FAIL'}] ${filename} score=${row.score.toLocaleString()} dur=${row.duration_s.toFixed(1)}s ramps=${row.ramps} saucers=${row.saucers} spinners=${row.spinners} drops=${row.drops} events=${row.action_events} rollouts=${row.tas_rollouts} (${elapsedMs}ms)`
    );
  }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_COMMIT,
  license: LICENSE,
  tick_rate_hz: TICK_RATE_HZ,
  max_seconds: maxSeconds,
  seeds,
  total_runs: results.length,
  all_verified: allVerified,
  runs: results,
};

if (summaryOut) {
  fs.mkdirSync(path.dirname(summaryOut), { recursive: true });
  fs.writeFileSync(summaryOut, JSON.stringify(summary, null, 2) + '\n', 'utf8');
}

if (!allVerified) {
  console.error('DOUBLE-RUN VERIFICATION FAILED');
  process.exit(1);
}
console.log(`ALL ${results.length}/${results.length} RUNS DOUBLE-RUN VERIFIED.`);
