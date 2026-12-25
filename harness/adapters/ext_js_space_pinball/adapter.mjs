import crypto from "node:crypto";
import { PhysicsEngine } from "./core/physics/PhysicsEngine.js";
import { GameState } from "./core/game/GameState.js";
import { PHYSICS_STEP } from "./core/config/physics.js";
import { TABLE_CONFIG } from "./core/config/table.js";

export const GAME_ID = "ext_js_space_pinball";
export const COMMIT_SHA = "cd39a2fd9e1f";
export const TICK_RATE_HZ = 120;
export const DEFAULT_MAX_TICKS = 10800; // 90 seconds at 120 Hz

export function createMulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRngWithState(seed) {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    getState() {
      return a >>> 0;
    },
    setState(s) {
      a = s >>> 0;
    },
  };
}

export function parseAction(token) {
  if (!token || token === ".") {
    return { left: false, right: false, plunger: false };
  }
  return {
    left: token.includes("L"),
    right: token.includes("R"),
    plunger: token.includes("P"),
  };
}

export function encodeAction(left, right, plunger) {
  let s = "";
  if (left) s += "L";
  if (right) s += "R";
  if (plunger) s += "P";
  return s || ".";
}

function emptyStats() {
  return {
    bumper_hits: 0,
    sling_hits: 0,
    target_hits: 0,
    drop_target_hits: 0,
    drop_target_bank_completes: 0,
    ramp_completions: 0,
    hyperspace_uses: 0,
    flipper_hits: 0,
    kickback_uses: 0,
    drains: 0,
    extra_balls: 0,
    max_ball_speed: 0,
    min_ball_y_in_play: TABLE_CONFIG.height,
  };
}

export class SpacePinballSim {
  constructor(seed = 42) {
    this.seed = seed >>> 0;
    this.rng = createRngWithState(this.seed);
    this.physics = new PhysicsEngine();
    this.gameState = new GameState(0);
    this.gameState.startGame();
    this.physics.resetBall();
    this.tick = 0;
    this.plungerWasDown = false;
    this.stats = emptyStats();
    this.lastEventTick = 0;
    this.eventDigest = []; // compact event records for determinism hash

    this.physics.on((evt) => {
      switch (evt.type) {
        case "BumperHit":
          this.gameState.onBumperHit(evt.elementId);
          this.stats.bumper_hits++;
          break;
        case "SlingHit":
          this.gameState.onSlingHit(evt.elementId);
          this.stats.sling_hits++;
          break;
        case "TargetHit":
          this.gameState.onTargetHit(evt.elementId);
          this.stats.target_hits++;
          break;
        case "DropTargetHit":
          this.gameState.onDropTargetHit(evt.elementId);
          this.stats.drop_target_hits++;
          break;
        case "DropTargetBankComplete":
          this.gameState.onDropTargetBankComplete(evt.elementId);
          this.stats.drop_target_bank_completes++;
          break;
        case "RampCompleted":
          this.gameState.onRampCompleted(evt.elementId);
          this.stats.ramp_completions++;
          break;
        case "HyperspaceUsed":
          this.gameState.onHyperspaceUsed(evt.elementId);
          this.stats.hyperspace_uses++;
          break;
        case "FlipperHit":
          this.stats.flipper_hits++;
          break;
        case "KickbackUsed":
          this.stats.kickback_uses++;
          break;
        case "Drain":
          this.stats.drains++;
          this.gameState.onDrain();
          this.physics.resetBall();
          this.plungerWasDown = false;
          break;
      }
      if (evt.type !== "FlipperHit") {
        this.lastEventTick = this.tick;
        this.eventDigest.push(`${this.tick}:${evt.type}:${evt.elementId}`);
      }
    });

    this.gameState.on((evt) => {
      if (evt.type === "ExtraBall") {
        this.stats.extra_balls++;
      }
    });
  }

  get isGameOver() {
    return this.gameState.getSnapshot().screen === "gameOver";
  }

  get score() {
    return this.gameState.getSnapshot().score;
  }

  get ball() {
    return this.physics.getState().ball;
  }

  get isInPlungerLane() {
    return this.physics.isBallInPlungerLane();
  }

  step(token = ".") {
    if (this.isGameOver) return [];
    const { left, right, plunger } = parseAction(token);
    this.physics.setFlipperPressed("left", left);
    this.physics.setFlipperPressed("right", right);

    if (plunger && !this.plungerWasDown) {
      this.physics.startChargePlunger();
    } else if (!plunger && this.plungerWasDown) {
      this.physics.releasePlunger();
    }
    this.plungerWasDown = plunger;

    const prevRandom = Math.random;
    Math.random = () => this.rng.next();
    let events;
    try {
      events = this.physics.step(PHYSICS_STEP);
    } finally {
      Math.random = prevRandom;
    }

    this.tick++;
    const b = this.physics.getState().ball;
    const sp = Math.hypot(b.vel.x, b.vel.y);
    if (sp > this.stats.max_ball_speed) this.stats.max_ball_speed = sp;
    if (!this.physics.isBallInPlungerLane() && b.pos.y < this.stats.min_ball_y_in_play) {
      this.stats.min_ball_y_in_play = b.pos.y;
    }
    return events;
  }

  snapshot() {
    const pState = this.physics.getState();
    const gState = this.gameState.getSnapshot();
    const internalGs = this.gameState.state;
    const internalPe = this.physics;
    return {
      tick: this.tick,
      rngState: this.rng.getState(),
      plungerWasDown: this.plungerWasDown,
      stats: { ...this.stats },
      lastEventTick: this.lastEventTick,
      peTimeMs: internalPe.timeMs,
      contactCooldownUntil: new Map(internalPe.contactCooldownUntil),
      ball: {
        pos: { x: pState.ball.pos.x, y: pState.ball.pos.y },
        vel: { x: pState.ball.vel.x, y: pState.ball.vel.y },
        prevPos: { x: pState.ball.prevPos.x, y: pState.ball.prevPos.y },
        radius: pState.ball.radius,
      },
      flippers: pState.flippers.map((f) => ({
        side: f.side,
        angle: f.angle,
        angularVel: f.angularVel,
        pivot: { x: f.pivot.x, y: f.pivot.y },
        length: f.length,
        angleRest: f.angleRest,
        angleActive: f.angleActive,
        pressed: f.pressed,
      })),
      bumperActiveUntil: new Map(pState.bumperActiveUntil),
      kickerActiveUntil: new Map(pState.kickerActiveUntil),
      droppedTargets: new Set(pState.droppedTargets),
      plungerCharge: pState.plungerCharge,
      plungerCharging: pState.plungerCharging,
      hyperspaceFlashUntil: pState.hyperspaceFlashUntil,
      hyperspaceExitFlashUntil: pState.hyperspaceExitFlashUntil,
      hyperspaceExitPos: pState.hyperspaceExitPos ? { ...pState.hyperspaceExitPos } : null,
      gs: {
        screen: internalGs.screen,
        score: internalGs.score,
        highScore: internalGs.highScore,
        ballsRemaining: internalGs.ballsRemaining,
        currentBall: internalGs.currentBall,
        rankIndex: internalGs.rankIndex,
        currentMissionId: internalGs.currentMissionId,
        missionProgress: new Map(internalGs.missionProgress),
        fuelLights: internalGs.fuelLights,
        tilt: { ...internalGs.tilt },
        multiplier: internalGs.multiplier,
        extraBallEarned: internalGs.extraBallEarned,
      },
      eventDigestLen: this.eventDigest.length,
    };
  }

  restore(snap) {
    this.tick = snap.tick;
    this.rng.setState(snap.rngState);
    this.plungerWasDown = snap.plungerWasDown;
    this.stats = { ...snap.stats };
    this.lastEventTick = snap.lastEventTick;
    this.physics.timeMs = snap.peTimeMs;
    this.physics.contactCooldownUntil = new Map(snap.contactCooldownUntil);
    const ps = this.physics.state;
    ps.ball.pos.x = snap.ball.pos.x;
    ps.ball.pos.y = snap.ball.pos.y;
    ps.ball.vel.x = snap.ball.vel.x;
    ps.ball.vel.y = snap.ball.vel.y;
    ps.ball.prevPos.x = snap.ball.prevPos.x;
    ps.ball.prevPos.y = snap.ball.prevPos.y;
    ps.ball.radius = snap.ball.radius;
    for (let i = 0; i < snap.flippers.length; i++) {
      const sf = snap.flippers[i];
      const df = ps.flippers[i];
      df.angle = sf.angle;
      df.angularVel = sf.angularVel;
      df.pressed = sf.pressed;
    }
    ps.bumperActiveUntil = new Map(snap.bumperActiveUntil);
    ps.kickerActiveUntil = new Map(snap.kickerActiveUntil);
    ps.droppedTargets = new Set(snap.droppedTargets);
    ps.plungerCharge = snap.plungerCharge;
    ps.plungerCharging = snap.plungerCharging;
    ps.hyperspaceFlashUntil = snap.hyperspaceFlashUntil;
    ps.hyperspaceExitFlashUntil = snap.hyperspaceExitFlashUntil;
    ps.hyperspaceExitPos = snap.hyperspaceExitPos ? { ...snap.hyperspaceExitPos } : null;

    const gs = this.gameState.state;
    gs.screen = snap.gs.screen;
    gs.score = snap.gs.score;
    gs.highScore = snap.gs.highScore;
    gs.ballsRemaining = snap.gs.ballsRemaining;
    gs.currentBall = snap.gs.currentBall;
    gs.rankIndex = snap.gs.rankIndex;
    gs.currentMissionId = snap.gs.currentMissionId;
    gs.missionProgress = new Map(snap.gs.missionProgress);
    gs.fuelLights = snap.gs.fuelLights;
    gs.tilt.warnings = snap.gs.tilt.warnings;
    gs.tilt.tilted = snap.gs.tilt.tilted;
    gs.tilt.tiltCooldownMs = snap.gs.tilt.tiltCooldownMs;
    gs.multiplier = snap.gs.multiplier;
    gs.extraBallEarned = snap.gs.extraBallEarned;
    this.eventDigest.length = snap.eventDigestLen;
  }

  summary() {
    const g = this.gameState.getSnapshot();
    const b = this.physics.getState().ball;
    return {
      score: g.score,
      balls_remaining: g.ballsRemaining,
      current_ball: g.currentBall,
      balls_lost: this.stats.drains,
      drains: this.stats.drains,
      extra_ball_earned: g.extraBallEarned,
      ticks: this.tick,
      end_reason: g.screen === "gameOver" ? "game_over" : "horizon_reached",
      bumper_hits: this.stats.bumper_hits,
      sling_hits: this.stats.sling_hits,
      target_hits: this.stats.target_hits,
      drop_target_hits: this.stats.drop_target_hits,
      drop_target_bank_completes: this.stats.drop_target_bank_completes,
      hyperspace_uses: this.stats.hyperspace_uses,
      flipper_hits: this.stats.flipper_hits,
      kickback_uses: this.stats.kickback_uses,
      max_ball_speed: Number(this.stats.max_ball_speed.toFixed(2)),
      min_ball_y_in_play: Number(this.stats.min_ball_y_in_play.toFixed(2)),
      final_ball: {
        x: Number(b.pos.x.toFixed(4)),
        y: Number(b.pos.y.toFixed(4)),
        vx: Number(b.vel.x.toFixed(4)),
        vy: Number(b.vel.y.toFixed(4)),
      },
    };
  }
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

export function hashActions(actions) {
  return sha256Hex(JSON.stringify(actions));
}

export function replayActions(seed, actions) {
  const sim = new SpacePinballSim(seed);
  for (let i = 0; i < actions.length; i++) {
    if (sim.isGameOver) break;
    sim.step(actions[i]);
  }
  const sum = sim.summary();
  const payload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    seed: seed >>> 0,
    ticks: sum.ticks,
    score: sum.score,
    balls_lost: sum.balls_lost,
    final_ball: sum.final_ball,
    events: sim.eventDigest,
    actions_sha256: hashActions(actions),
  });
  return {
    summary: sum,
    determinism_hash: sha256Hex(payload),
    actions_sha256: hashActions(actions),
  };
}
