import crypto from "node:crypto";
import * as C from "./core/constants.mjs";
import { setInputFromAction, resetInput, getPrevSpace, setPrevSpace } from "./core/input.mjs";
import { trackLen, pads, loops, frameAt, tangentYaw } from "./core/path.mjs";
import * as P from "./core/player.mjs";

export const TICK_HZ = 60;
export const DT = 1 / TICK_HZ;
export const COMMIT_SHA = "c97ffe0c6cb6c5a63a540662092e2a8ff1882ffe";
export const UPSTREAM_REPO = "https://github.com/BenjaminWFox/unicorn-drift-js13kgames-2026";
export const UPSTREAM_LICENSE = "MIT";

export { C, P, trackLen, pads, loops, frameAt, tangentYaw };

export class UnicornDriftAdapter {
  constructor() {
    this.reset();
  }

  reset() {
    resetInput();
    P.resetPlayer();
    this.ticks = 0;
    this.crashes = 0;
    this.driftTicks = 0;
    this.driftBoostCount = 0;
    this.boostPadHits = 0;
    this.maxSlideCharge = 0;
    this.maxSpeed = 0;
    this.driftIntegral = 0;
    this.actions = [];
    this._prevFalling = 0;
    this._prevExitBoost = 0;
    this._prevPadAt = -1;
  }

  step(action = "N") {
    this.actions.push(action);
    const prevFalling = P.falling;
    const prevExit = P.getExitBoost();
    const prevPad = P.getPadAt();

    setInputFromAction(action);
    P.updatePlayer(DT);
    this.ticks += 1;

    if (prevFalling <= 0 && P.falling > 0) {
      this.crashes += 1;
    }
    if (P.slide > 0) {
      this.driftTicks += 1;
      this.driftIntegral += Math.abs(P.slip) * Math.max(0, P.speed) * DT * 10;
    }
    if (P.slideCharge > this.maxSlideCharge) {
      this.maxSlideCharge = P.slideCharge;
    }
    if (P.speed > this.maxSpeed) {
      this.maxSpeed = P.speed;
    }
    const curExit = P.getExitBoost();
    if (curExit > prevExit + 0.05) {
      this.driftBoostCount += 1;
    }
    const curPad = P.getPadAt();
    if (curPad >= 0 && curPad !== prevPad) {
      this.boostPadHits += 1;
    }
    this._prevFalling = P.falling;
    this._prevExitBoost = curExit;
    this._prevPadAt = curPad;
  }

  snapshot() {
    return {
      player: P.snapshotPlayer(),
      prevSpace: getPrevSpace(),
      ticks: this.ticks,
      crashes: this.crashes,
      driftTicks: this.driftTicks,
      driftBoostCount: this.driftBoostCount,
      boostPadHits: this.boostPadHits,
      maxSlideCharge: this.maxSlideCharge,
      maxSpeed: this.maxSpeed,
      driftIntegral: this.driftIntegral,
    };
  }

  restore(snap) {
    P.restorePlayer(snap.player);
    setPrevSpace(snap.prevSpace);
    this.ticks = snap.ticks;
    this.crashes = snap.crashes;
    this.driftTicks = snap.driftTicks;
    this.driftBoostCount = snap.driftBoostCount;
    this.boostPadHits = snap.boostPadHits;
    this.maxSlideCharge = snap.maxSlideCharge;
    this.maxSpeed = snap.maxSpeed;
    this.driftIntegral = snap.driftIntegral;
  }

  getDriftScore() {
    return Math.round(this.driftIntegral + this.driftBoostCount * 100);
  }

  metrics() {
    return {
      finished: P.finished === 1,
      ticks: this.ticks,
      race_time_sec: Number((P.finished ? P.lastTime : P.raceTime).toFixed(6)),
      dist: Number(P.dist.toFixed(6)),
      track_len: Number(trackLen.toFixed(6)),
      target_dist: Number((trackLen * C.LAPS).toFixed(6)),
      laps: C.LAPS,
      s: Number(P.s.toFixed(6)),
      x: Number(P.x.toFixed(6)),
      heading: Number(P.heading.toFixed(6)),
      travel: Number(P.travel.toFixed(6)),
      speed: Number(P.speed.toFixed(6)),
      max_speed: Number(this.maxSpeed.toFixed(6)),
      crashes: this.crashes,
      drift_ticks: this.driftTicks,
      drift_boost_count: this.driftBoostCount,
      boost_pad_hits: this.boostPadHits,
      max_slide_charge: Number(this.maxSlideCharge.toFixed(6)),
      drift_score: this.getDriftScore(),
      rng_calls: 0,
    };
  }

  stateHash() {
    const m = this.metrics();
    const payload = JSON.stringify([
      m.finished, m.ticks, m.race_time_sec, m.dist,
      m.s, m.x, m.heading, m.travel, m.speed,
      m.crashes, m.drift_ticks, m.drift_boost_count,
      m.boost_pad_hits, m.drift_score,
    ]);
    return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
  }
}

export function replayActions(actions) {
  const env = new UnicornDriftAdapter();
  for (let i = 0; i < actions.length; i++) {
    env.step(actions[i]);
    if (P.finished) break;
  }
  return {
    metrics: env.metrics(),
    stateHash: env.stateHash(),
    actionsSha256: "sha256:" + crypto.createHash("sha256").update(JSON.stringify(env.actions)).digest("hex"),
    executedTicks: env.ticks,
  };
}
