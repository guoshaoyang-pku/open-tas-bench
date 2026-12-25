import crypto from "node:crypto";
import {
  RuleEngine,
  CAMPAIGN_LEVELS,
  generateLevel,
  validateLevel,
  verifyReplayDeterminism,
} from "./engine_bundle.mjs";

export const GAME_ID = "ext_js_ruleshift";
export const COMMIT_SHA = "d72a59f88e25";
export const UPSTREAM_REPO = "https://github.com/Jeevan-0508/ruleshift";
export const UPSTREAM_LICENSE = "MIT";
export const TICK_RATE_HZ = 10; // 100ms deterministic virtual clock step per action
export const DIRS = ["UP", "DOWN", "LEFT", "RIGHT"];

export const LEVEL_MAP = new Map(CAMPAIGN_LEVELS.map((l) => [l.id, l]));

export function getLevelById(levelId) {
  if (LEVEL_MAP.has(levelId)) return LEVEL_MAP.get(levelId);
  const m = /^gen-(\d+)$/.exec(levelId);
  if (m) {
    return generateLevel({
      seed: Number(m[1]),
      world: 3,
      difficulty: 5,
      ruleCount: 4,
    });
  }
  throw new Error(`Unknown level_id: ${levelId}`);
}

/**
 * Runs `fn` with a deterministic virtual Date.now clock injected around
 * src/engine/events.ts without modifying any upstream game rules.
 */
export function withDeterministicClock(fn, startMs = 0, stepMs = 100) {
  const realDateNow = Date.now;
  let nowMs = startMs;
  const clock = {
    now: () => nowMs,
    advance: (delta = stepMs) => {
      nowMs += delta;
      return nowMs;
    },
    set: (v) => {
      nowMs = v;
    },
  };
  Date.now = () => nowMs;
  try {
    return fn(clock);
  } finally {
    Date.now = realDateNow;
  }
}

export function sha256Hex(payload) {
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function cloneEngine(e) {
  const clone = new RuleEngine(e.level);
  clone.objects = e.objects.map((o) => ({
    ...o,
    pos: { ...o.pos },
    flags: new Set(o.flags),
  }));
  clone.playerPos = { ...e.playerPos };
  clone.exitPos = { ...e.exitPos };
  clone.deaths = e.deaths;
  clone.moveHistory = [...e.moveHistory];
  clone.gravityReversed = e.gravityReversed;
  clone.exitHidden = e.exitHidden;
  clone.firedThisAttempt = new Set(e.firedThisAttempt);
  clone.outcome = e.outcome;
  clone.secondsRemaining = e.secondsRemaining;
  return clone;
}

export function stateSignature(e) {
  const objSig = e.objects
    .map(
      (o) =>
        `${o.id}:${o.alive ? 1 : 0}:${[...o.flags].sort().join(",")}:${o.pos.x},${o.pos.y}`
    )
    .join("|");
  const firedSig = [...e.firedThisAttempt].sort().join(",");
  const hasBackwardsRule = e.level.rules.some(
    (r) => r.trigger === "MOVE_DIRECTION" && r.condition.direction === "BACKWARDS"
  );
  const lastDir = hasBackwardsRule && e.moveHistory.length > 0
    ? e.moveHistory[e.moveHistory.length - 1]
    : "";
  return `${e.playerPos.x},${e.playerPos.y}|${e.deaths}|${e.gravityReversed ? 1 : 0}|${e.exitHidden ? 1 : 0}|${lastDir}|${firedSig}|${objSig}`;
}

export function serializeEngineState(e) {
  return {
    outcome: e.outcome,
    deaths: e.deaths,
    playerPos: { x: e.playerPos.x, y: e.playerPos.y },
    exitPos: { x: e.exitPos.x, y: e.exitPos.y },
    gravityReversed: e.gravityReversed,
    exitHidden: e.exitHidden,
    secondsRemaining: Number.isFinite(e.secondsRemaining) ? e.secondsRemaining : null,
    firedThisAttempt: [...e.firedThisAttempt].sort(),
    objects: e.objects.map((o) => ({
      id: o.id,
      kind: o.kind,
      pos: { x: o.pos.x, y: o.pos.y },
      alive: o.alive,
      flags: [...o.flags].sort(),
    })),
  };
}

/**
 * Execute an action sequence headlessly against the real RuleEngine
 * with a deterministic virtual clock injected.
 * Actions: "UP" | "DOWN" | "LEFT" | "RIGHT" | "RESPAWN"
 */
export function runLevel(level, actions) {
  return withDeterministicClock((clock) => {
    const engine = new RuleEngine(level);
    let moves = 0;
    let respawns = 0;

    for (const action of actions) {
      clock.advance(100);
      if (action === "RESPAWN") {
        engine.respawn();
        respawns++;
        continue;
      }
      if (!DIRS.includes(action)) {
        throw new Error(`Invalid action: ${action}`);
      }
      moves++;
      const outcome = engine.move(action);
      if (outcome === "GOAL") break;
    }

    const events = engine.log.all().map((ev) => ({
      seq: ev.seq,
      t: ev.t,
      type: ev.type,
      data: ev.data,
    }));
    const finalState = serializeEngineState(engine);
    const actionsSha = sha256Hex(JSON.stringify(actions));

    const canonicalPayload = JSON.stringify({
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: level.id,
      rng_seed: level.seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions,
      moves,
      respawns,
      final_state: finalState,
      events,
    });
    const determinismHash = sha256Hex(canonicalPayload);

    const upstreamReplayOk =
      respawns === 0
        ? verifyReplayDeterminism(level, actions, events)
        : true;

    return {
      level_id: level.id,
      level_name: level.name,
      rng_seed: level.seed,
      actions: [...actions],
      moves,
      respawns,
      frames_or_moves: actions.length,
      outcome: engine.outcome,
      deaths: engine.deaths,
      cleared: engine.outcome === "GOAL",
      events_count: events.length,
      events,
      final_state: finalState,
      actions_sha256: actionsSha,
      determinism_hash: determinismHash,
      upstream_replay_ok: upstreamReplayOk,
    };
  });
}

export function verifyDoubleRun(level, actions) {
  const run1 = runLevel(level, actions);
  const run2 = runLevel(level, actions);
  const match =
    run1.determinism_hash === run2.determinism_hash &&
    run1.actions_sha256 === run2.actions_sha256 &&
    run1.outcome === run2.outcome &&
    run1.deaths === run2.deaths &&
    run1.moves === run2.moves &&
    run1.events_count === run2.events_count;
  return {
    verified: match,
    run1,
    run2,
  };
}

export { CAMPAIGN_LEVELS, validateLevel };
