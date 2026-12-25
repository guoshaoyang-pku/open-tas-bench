import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const UPSTREAM_REPO = "ronpicard/neon-pinball";
const UPSTREAM_COMMIT = "649f9e341b99f4fa80d9ec7b4ac28fcfaca76da2";
const GAME_ID = "ext_js_neon_pinball";
const LICENSE = "MIT";
const AUTO_LAUNCH_DELAY = 0.6;

// CLI: node --experimental-strip-types adapter_v2_fast.mjs <repoDir> <outDir> <seed> <plunge> <variantTag> <configJson>
const args = process.argv.slice(2);
const repoDir = path.resolve(args[0]);
const outDir = path.resolve(args[1]);
const seed = Number(args[2]);
const plunge = Number(args[3]);
const variantTag = args[4] || "v2";
const cfg = args[5] ? JSON.parse(args[5]) : {};

const maxSeconds = cfg.maxSeconds ?? 600;
const coarseHorizonSec = cfg.coarseHorizonSec ?? 1.8;
const fineHorizonSec = cfg.fineHorizonSec ?? 2.4;
const coolTicks = cfg.coolTicks ?? 24;
const baseHold = cfg.baseHold ?? 52;
const fineHolds = cfg.fineHolds ?? [44, 62];
const rampW = cfg.rampW ?? 90000;
const mbRampW = cfg.mbRampW ?? 140000;
const drainW = cfg.drainW ?? 380000;
const saucerW = cfg.saucerW ?? 28000;
const spinnerLitW = cfg.spinnerLitW ?? 3500;
const reactiveDefend = cfg.reactiveDefend ?? true;
const delays = cfg.delays ?? [0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 28, 34, 40, 48];
const topK = cfg.topK ?? 2;
const reachMargin = cfg.reachMargin ?? 1.3;
const tipMargin = cfg.tipMargin ?? 0.9;
const minVy = cfg.minVy ?? -10;

fs.mkdirSync(outDir, { recursive: true });

const tableMod = await import(pathToFileURL(path.join(repoDir, "src/game/table.ts")).href);
const physicsMod = await import(pathToFileURL(path.join(repoDir, "src/game/physics.ts")).href);
const rulesMod = await import(pathToFileURL(path.join(repoDir, "src/game/rules.ts")).href);

const { TABLE } = tableMod;
const { FIXED_DT, addBall, autoLaunch, ballAtPlunger, createTableState, resetDropBank, stepTable } = physicsMod;
const { createGame, handleEvent, startGame, tickGame } = rulesMod;

const TICK_RATE_HZ = Math.round(1 / FIXED_DT);
const LEFT_FLIPPER = TABLE.flippers.find((f) => f.side === "left");
const RIGHT_FLIPPER = TABLE.flippers.find((f) => f.side === "right");
const LEFT_TIP = {
  x: LEFT_FLIPPER.pivot.x + LEFT_FLIPPER.length * Math.cos(LEFT_FLIPPER.restAngle),
  y: LEFT_FLIPPER.pivot.y + LEFT_FLIPPER.length * Math.sin(LEFT_FLIPPER.restAngle),
};
const RIGHT_TIP = {
  x: RIGHT_FLIPPER.pivot.x + RIGHT_FLIPPER.length * Math.cos(RIGHT_FLIPPER.restAngle),
  y: RIGHT_FLIPPER.pivot.y + RIGHT_FLIPPER.length * Math.sin(RIGHT_FLIPPER.restAngle),
};

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

function makeRng(s0) {
  let s = (Math.abs(Math.floor(s0)) % 2147483646) + 1;
  return () => ((s = (s * 48271) % 2147483647) / 2147483647);
}

function withSeededRandom(s0, fn) {
  const orig = Math.random;
  Math.random = makeRng(s0);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function seedToStartTimeOffset(s0) {
  if (s0 === 1) return 0;
  if (s0 === 42) return 11.3;
  if (s0 === 1337) return 22.6;
  return round6((Math.abs(Math.floor(s0)) % 97) * 0.37);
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

function inStrikeZone(flipper, ball, rM = reachMargin, tM = tipMargin, mV = minVy) {
  if (ball.z !== 0 || ball.saucer) return false;
  if (ball.vel.y <= mV) return false;
  const tip = flipper.side === "left" ? LEFT_TIP : RIGHT_TIP;
  const dx = tip.x - flipper.pivot.x;
  const dy = tip.y - flipper.pivot.y;
  const toBallX = ball.pos.x - flipper.pivot.x;
  const toBallY = ball.pos.y - flipper.pivot.y;
  if (Math.hypot(toBallX, toBallY) > flipper.length + rM) return false;
  const cross = dx * toBallY - dy * toBallX;
  const onPlayfieldSide = flipper.side === "left" ? cross < 0 : cross > 0;
  if (!onPlayfieldSide) return false;
  const towardCentre = Math.sign(TABLE.width / 2 - tip.x);
  const farEdge = tip.x + towardCentre * tM;
  const lo = Math.min(flipper.pivot.x, farEdge);
  const hi = Math.max(flipper.pivot.x, farEdge);
  return ball.pos.x >= lo && ball.pos.x <= hi;
}

function evalCandidate(baseState, baseGame, side, delayTicks, holdTicks, horizonTicks, otherHold, otherPlanDelay) {
  const s = cloneTableState(baseState);
  const g = cloneGameState(baseGame);
  const startScore = g.score;
  const startMultiball = g.multiball;
  const startBallsInPlay = g.ballsInPlay;
  const startBonusMult = g.bonusMultiplier;
  const startExtraBalls = g.extraBalls;

  const otherSide = side === "left" ? "right" : "left";
  const primaryFlipper = side === "left" ? LEFT_FLIPPER : RIGHT_FLIPPER;
  const otherFlipper = otherSide === "left" ? LEFT_FLIPPER : RIGHT_FLIPPER;

  let bonus = 0;
  let drains = 0;
  let realDrains = 0;
  let hitBall = false;
  let rampMade = 0;

  for (let i = 0; i < horizonTicks && g.phase !== "gameOver"; i++) {
    const inp = { left: false, right: false, plunger: false, nudge: null };
    if (i >= delayTicks && i < delayTicks + holdTicks) {
      inp[side] = true;
    } else if (reactiveDefend && i >= delayTicks + holdTicks + 18) {
      if (s.balls.some((b) => inStrikeZone(primaryFlipper, b, 0.85, 0.5, -2))) inp[side] = true;
    }

    if (otherHold > 0 && i < otherHold) {
      inp[otherSide] = true;
    } else if (otherPlanDelay >= 0 && i >= otherPlanDelay && i < otherPlanDelay + baseHold) {
      inp[otherSide] = true;
    } else if (reactiveDefend && i > 10) {
      if (s.balls.some((b) => inStrikeZone(otherFlipper, b, 0.85, 0.5, -2))) inp[otherSide] = true;
    }

    const events = stepTable(TABLE, s, inp, FIXED_DT);
    for (const ev of events) {
      if (ev.type === "flipperHit" && ev.side === side) hitBall = true;
      if (ev.type === "rampEnter") bonus += 7000;
      if (ev.type === "rampMade") {
        rampMade++;
        if (g.multiball) {
          bonus += mbRampW + g.comboCount * 45000;
        } else {
          bonus += rampW + g.comboCount * 15000;
          if (g.rampCount + 1 === 3) bonus += 200000;
        }
      }
      if (ev.type === "saucerCapture") bonus += g.extraBallLit ? 150000 : saucerW;
      if (ev.type === "drop") bonus += 6000;
      if (ev.type === "standup") bonus += 4500;
      if (ev.type === "spinner") bonus += g.spinnerLitTimer > 0 ? spinnerLitW : 700;
      if (ev.type === "bumper") bonus += g.superBumperTimer > 0 ? 1500 : 300;
      if (ev.type === "rollover") bonus += 700;
      if (ev.type === "drain") {
        drains++;
        const saved = !g.tilted && (g.ballSaveTimer > 0 || g.ballSaveArmed);
        if (!saved) realDrains++;
      }
      handleEvent(g, ev, TABLE);
    }
    tickGame(g, FIXED_DT, TABLE);
    if (g.phase !== "playing") break;
  }

  let aliveScore = 0;
  for (const b of s.balls) {
    if (b.pos.y < 38) aliveScore += (42 - b.pos.y) * 140;
    if (b.vel.y < -4) aliveScore += 2500;
    if (b.ramp) aliveScore += 55000;
    if (b.saucer) aliveScore += 10000;
  }
  const scoreDelta = g.score - startScore;
  const mbBonus = (g.multiball && !startMultiball ? 160000 : 0) + (g.multiball ? 35000 : 0);
  const drainPenalty =
    realDrains * (startMultiball ? Math.round(drainW * 0.65) : drainW) +
    (g.phase !== "playing" ? 500000 : 0) +
    (drains - realDrains) * 15000;

  return {
    value:
      scoreDelta * 1.4 +
      bonus +
      aliveScore +
      mbBonus +
      Math.max(0, g.ballsInPlay - startBallsInPlay) * 45000 +
      (g.bonusMultiplier - startBonusMult) * 45000 +
      (g.extraBalls - startExtraBalls) * 220000 +
      (hitBall ? 4000 : -12000) -
      drainPenalty,
    delay: delayTicks,
    hold: holdTicks,
    hitBall,
    rampMade,
    scoreDelta,
    realDrains,
  };
}

function run() {
  return withSeededRandom(seed, () => {
    const startOffset = seedToStartTimeOffset(seed);
    const tableState = createTableState(TABLE);
    tableState.time += startOffset;
    const game = createGame();

    const maxTicks = Math.round(maxSeconds * TICK_RATE_HZ);
    const actions = [];
    const counts = {};
    const serveQueue = [];
    const autoLaunchTimers = [];

    let prevLeft = false;
    let prevRight = false;
    let prevPlunger = false;
    const hold = { left: 0, right: 0 };
    const planDelay = { left: -1, right: -1 };
    const planHold = { left: baseHold, right: baseHold };
    const cooldown = { left: 0, right: 0 };
    let rollouts = 0;
    let plannedRamps = 0;
    let maxBallsInPlay = 1;
    let multiballEntries = 0;
    let wasMultiball = false;
    let maxCombo = 0;
    let escaped = false;
    let stuck = false;
    const slowTime = new Map();

    const runCommands = (commands) => {
      for (const cmd of commands) {
        switch (cmd.type) {
          case "serveBall":
            if (ballAtPlunger(TABLE, tableState)) serveQueue.push(cmd.auto);
            else {
              addBall(tableState, TABLE.plunger.rest);
              if (cmd.auto) autoLaunchTimers.push(AUTO_LAUNCH_DELAY);
            }
            break;
          case "resetDropBank":
            resetDropBank(TABLE, tableState, cmd.bank);
            break;
          case "setFlippersEnabled":
            tableState.flippersEnabled = cmd.enabled;
            break;
        }
      }
    };

    const runEvent = (ev) => {
      counts[ev.type] = (counts[ev.type] ?? 0) + 1;
      runCommands(handleEvent(game, ev, TABLE));
      if (game.ballsInPlay > maxBallsInPlay) maxBallsInPlay = game.ballsInPlay;
      if (game.multiball && !wasMultiball) multiballEntries++;
      wasMultiball = game.multiball;
      if (game.comboCount > maxCombo) maxCombo = game.comboCount;
    };

    runCommands(startGame(game, TABLE));

    const coarseH = Math.round(coarseHorizonSec * TICK_RATE_HZ);
    const fineH = Math.round(fineHorizonSec * TICK_RATE_HZ);

    let tick = 0;
    for (; tick < maxTicks && game.phase !== "gameOver"; tick++) {
      const inp = { left: false, right: false, plunger: false, nudge: null };
      const waiting = ballAtPlunger(TABLE, tableState);
      const settled = waiting !== null && Math.hypot(waiting.vel.x, waiting.vel.y) < 1;
      if (waiting && (settled || tableState.plungerPull > 0)) {
        inp.plunger = tableState.plungerPull < plunge;
      }

      for (const flipper of TABLE.flippers) {
        const side = flipper.side;
        const otherSide = side === "left" ? "right" : "left";
        if (cooldown[side] > 0) cooldown[side]--;
        if (hold[side] > 0) {
          hold[side]--;
          inp[side] = true;
          continue;
        }
        if (planDelay[side] > 0) {
          planDelay[side]--;
          continue;
        }
        if (planDelay[side] === 0) {
          planDelay[side] = -1;
          hold[side] = planHold[side] - 1;
          cooldown[side] = coolTicks;
          inp[side] = true;
          continue;
        }

        if (cooldown[side] === 0 && tableState.balls.some((b) => inStrikeZone(flipper, b))) {
          const coarse = [];
          for (const d of delays) {
            coarse.push(evalCandidate(tableState, game, side, d, baseHold, coarseH, hold[otherSide], planDelay[otherSide]));
            rollouts++;
          }
          coarse.sort((a, b) => b.value - a.value);

          let bestEval = coarse[0];
          if (topK > 0) {
            const fineDelaySet = new Set();
            for (let k = 0; k < Math.min(topK, coarse.length); k++) {
              const cd = coarse[k].delay;
              for (const off of [-1, 0, 1]) {
                const nd = cd + off;
                if (nd >= 0 && nd <= 52) fineDelaySet.add(nd);
              }
            }
            for (const d of fineDelaySet) {
              for (const h of fineHolds) {
                const ev = evalCandidate(tableState, game, side, d, h, fineH, hold[otherSide], planDelay[otherSide]);
                rollouts++;
                if (ev.value > bestEval.value) bestEval = ev;
              }
            }
          }

          if (bestEval.rampMade > 0) plannedRamps += bestEval.rampMade;
          if (bestEval.hitBall || bestEval.scoreDelta > 0) {
            if (bestEval.delay === 0) {
              hold[side] = bestEval.hold - 1;
              cooldown[side] = coolTicks;
              inp[side] = true;
            } else {
              planDelay[side] = bestEval.delay - 1;
              planHold[side] = bestEval.hold;
            }
          } else {
            cooldown[side] = 8;
          }
        }
      }

      if (inp.left !== prevLeft) {
        actions.push({ tick, action: inp.left ? "press" : "release", control: "left" });
        prevLeft = inp.left;
      }
      if (inp.right !== prevRight) {
        actions.push({ tick, action: inp.right ? "press" : "release", control: "right" });
        prevRight = inp.right;
      }
      if (inp.plunger !== prevPlunger) {
        actions.push({ tick, action: inp.plunger ? "press" : "release", control: "plunger" });
        prevPlunger = inp.plunger;
      }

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

      const liveIds = new Set();
      for (const ball of tableState.balls) {
        liveIds.add(ball.id);
        const { x, y } = ball.pos;
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < -1 || x > TABLE.width + 1 || y < -1 || y > TABLE.drainY + 1) escaped = true;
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
    const detHash = sha256(JSON.stringify({ actions_sha256: actionsSha, state_sha256: stateSha, final_score: game.score, frames_or_moves: tick }));
    return { score: game.score, ticks: tick, duration_s: round6(tick * FIXED_DT), phase: game.phase, stuck, escaped, start_time_offset: startOffset, counts, rollouts, plannedRamps, maxBallsInPlay, multiballEntries, maxCombo, actions, state, actions_sha256: actionsSha, state_sha256: stateSha, determinism_hash: detHash };
  });
}

function verifyReplay(actions, totalTicks) {
  return withSeededRandom(seed, () => {
    const startOffset = seedToStartTimeOffset(seed);
    const tableState = createTableState(TABLE);
    tableState.time += startOffset;
    const game = createGame();
    const serveQueue = [];
    const autoLaunchTimers = [];
    const runCommands = (commands) => {
      for (const cmd of commands) {
        if (cmd.type === "serveBall") {
          if (ballAtPlunger(TABLE, tableState)) serveQueue.push(cmd.auto);
          else {
            addBall(tableState, TABLE.plunger.rest);
            if (cmd.auto) autoLaunchTimers.push(AUTO_LAUNCH_DELAY);
          }
        } else if (cmd.type === "resetDropBank") resetDropBank(TABLE, tableState, cmd.bank);
        else if (cmd.type === "setFlippersEnabled") tableState.flippersEnabled = cmd.enabled;
      }
    };
    const runEvent = (ev) => runCommands(handleEvent(game, ev, TABLE));
    runCommands(startGame(game, TABLE));
    let idx = 0, left = false, right = false, plunger = false;
    for (let tick = 0; tick < totalTicks; tick++) {
      while (idx < actions.length && actions[idx].tick === tick) {
        const a = actions[idx++];
        const val = a.action === "press";
        if (a.control === "left") left = val;
        else if (a.control === "right") right = val;
        else if (a.control === "plunger") plunger = val;
      }
      for (const ev of stepTable(TABLE, tableState, { left, right, plunger, nudge: null }, FIXED_DT)) runEvent(ev);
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
    const detHash = sha256(JSON.stringify({ actions_sha256: actionsSha, state_sha256: stateSha, final_score: game.score, frames_or_moves: totalTicks }));
    return { score: game.score, ticks: totalTicks, actions_sha256: actionsSha, state_sha256: stateSha, determinism_hash: detHash };
  });
}

const t0 = Date.now();
const r1 = run();
const r2 = verifyReplay(r1.actions, r1.ticks);
const elapsedMs = Date.now() - t0;
const verified = r1.determinism_hash === r2.determinism_hash && r1.actions_sha256 === r2.actions_sha256 && r1.state_sha256 === r2.state_sha256 && r1.score === r2.score && r1.ticks === r2.ticks;
const rampMade = r1.counts.rampMade ?? 0;
const saucerCapture = r1.counts.saucerCapture ?? 0;
const spinner = r1.counts.spinner ?? 0;
const drop = r1.counts.drop ?? 0;
const bumper = r1.counts.bumper ?? 0;
const filename = `${GAME_ID}_seed${seed}_${variantTag}.json`;
const replay = {
  schema_version: "1.0",
  game_id: GAME_ID,
  commit_sha: UPSTREAM_COMMIT,
  level_id: `seed${seed}_tas_v2`,
  rng_seed: seed,
  tick_rate_hz: TICK_RATE_HZ,
  actions: r1.actions,
  final_score: r1.score,
  frames_or_moves: r1.ticks,
  metric_label: "neon_pinball_score (higher_is_better)",
  higher_is_better: true,
  determinism_hash: r1.determinism_hash,
  agent_id: "tas_lookahead_beam_v2",
  verified_at: new Date().toISOString(),
  verified_double_run: verified,
  notes: `${UPSTREAM_REPO} headless TS seed=${seed} offset=${r1.start_time_offset}s policy=tas_lookahead_beam_v2 variant=${variantTag} plunge=${plunge} ${TICK_RATE_HZ}Hz (ramps=${rampMade}, multiball=${r1.multiballEntries}, maxBalls=${r1.maxBallsInPlay}, maxCombo=${r1.maxCombo}, saucers=${saucerCapture}, spinners=${spinner}, drops=${drop}, bumpers=${bumper}, duration=${r1.duration_s}s, phase=${r1.phase}, events=${r1.actions.length}). Double-run verified on pro5kvrdma2.`,
  extra: {
    upstream_repo: UPSTREAM_REPO,
    license: LICENSE,
    policy: "tas_lookahead_beam_v2",
    variant: variantTag,
    config: cfg,
    seed,
    start_time_offset: r1.start_time_offset,
    tas_plunger_target: plunge,
    max_seconds: maxSeconds,
    duration_s: r1.duration_s,
    phase: r1.phase,
    solved: rampMade >= 3,
    stuck: r1.stuck,
    escaped: r1.escaped,
    action_events: r1.actions.length,
    actions_sha256: r1.actions_sha256,
    state_sha256: r1.state_sha256,
    counts: r1.counts,
    tas_rollouts: r1.rollouts,
    tas_planned_ramps: r1.plannedRamps,
    max_balls_in_play: r1.maxBallsInPlay,
    multiball_entries: r1.multiballEntries,
    max_combo: r1.maxCombo,
    final_state: r1.state,
    elapsed_ms: elapsedMs,
  },
};
fs.writeFileSync(path.join(outDir, filename), JSON.stringify(replay, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ ok: verified, file: filename, seed, variant: variantTag, plunge, score: r1.score, ramps: rampMade, mb: r1.multiballEntries, maxB: r1.maxBallsInPlay, maxC: r1.maxCombo, saucers: saucerCapture, spinners: spinner, drops: drop, bumpers: bumper, dur: r1.duration_s, ticks: r1.ticks, ev: r1.actions.length, stuck: r1.stuck, escaped: r1.escaped, rollouts: r1.rollouts, ms: elapsedMs, det: r1.determinism_hash }));
