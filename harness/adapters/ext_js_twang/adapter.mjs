import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_RULES_PATH =
  process.env.TWANG_RULES_PATH ||
  "/tmp/open-tas-ext-batch25/twang/twang-main/public/js/rules.js";

export const UPSTREAM_REPO = "JohannesRabauer/twang";
export const COMMIT_SHA = "5d8f7f953c0f986bba9fc54540dd275bcd263be0";
export const LICENSE = "MIT";
export const GAME_ID = "ext_js_twang";
export const TICK_RATE_HZ = 60;

export async function loadRules(rulesPath = DEFAULT_RULES_PATH) {
  return import(pathToFileURL(path.resolve(rulesPath)).href);
}

/**
 * Canonicalize an object with sorted keys for stable SHA-256 hashing.
 */
export function canonicalStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalStringify).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return (
    "{" +
    keys.map((k) => JSON.stringify(k) + ":" + canonicalStringify(value[k])).join(",") +
    "}"
  );
}

export function extractStateSnapshot(g, ticks) {
  return {
    ticks,
    mode: g.mode,
    kind: g.kind,
    seed: g.seed,
    s: g.s,
    nid: g.nid,
    scores: g.scores,
    snaps: g.snaps,
    verse: g.verse,
    choruses: g.choruses,
    inTime: g.inTime,
    streak: g.streak,
    bestStreak: g.bestStreak,
    perfect: g.perfect,
    together: g.together,
    groove: g.groove,
    bars: g.bars,
    phase: Number(g.phase.toFixed(12)),
    t: Number(g.t.toFixed(12)),
    over: g.over,
    perks: g.perks,
    offer: g.offer,
    songs: g.songs,
    pinsCount: g.pins.length,
    log: g.log,
  };
}

export function hashStateSnapshot(snapshot) {
  const hash = crypto
    .createHash("sha256")
    .update(canonicalStringify(snapshot))
    .digest("hex");
  return `sha256:${hash}`;
}

export function createInitialGame(rules, { mode = "daily", seed = 42, kind = "classic", goals = 15 } = {}) {
  const g = rules.newGame(mode, seed, 0, kind);
  if (mode !== "duel" && goals >= 0) {
    g.pool = rules.perkPool(goals);
  }
  return g;
}

/**
 * Replay an exact list of timestamped engine actions against a fresh upstream game state.
 * Action formats:
 *   { tick, op: "pick", id: "<perk>" }
 *   { tick, op: "select_and_snap", ids: [pinId, ...] }
 *   { tick, op: "toggle", id: pinId }
 *   { tick, op: "snap" }
 */
export function replayActions(rules, config, actions, { maxTicks = 20000 } = {}) {
  const g = createInitialGame(rules, config);
  let tick = 0;
  let ai = 0;
  const snapEvents = [];

  while (!g.over && tick < maxTicks) {
    while (ai < actions.length && actions[ai].tick === tick) {
      const act = actions[ai++];
      if (act.op === "pick") {
        const ok = rules.pick(g, act.id);
        if (!ok) throw new Error(`Invalid pick "${act.id}" at tick ${tick}`);
      } else if (act.op === "toggle") {
        const ok = rules.toggle(g, act.id);
        if (!ok) throw new Error(`Invalid toggle ${act.id} at tick ${tick}`);
      } else if (act.op === "snap") {
        const res = rules.snap(g);
        if (!res) throw new Error(`Invalid snap at tick ${tick}`);
        snapEvents.push({ tick, ...res, pins: res.pins.length, landed: res.landed.length });
      } else if (act.op === "select_and_snap") {
        // Clear any existing selection
        while (g.sel.length > 0) rules.toggle(g, g.sel[0]);
        for (const id of act.ids) {
          const ok = rules.toggle(g, id);
          if (!ok) throw new Error(`Invalid toggle ${id} in select_and_snap at tick ${tick}`);
        }
        const res = rules.snap(g);
        if (!res) {
          throw new Error(`Invalid select_and_snap at tick ${tick}: ids=${JSON.stringify(act.ids)}`);
        }
        snapEvents.push({
          tick,
          n: res.n,
          shape: res.shape,
          pts: res.pts,
          mult: res.mult,
          dot: res.dot,
          beat: res.beat,
          groove: res.groove,
          pearls: res.pearls,
          joker: res.joker,
          chorus: res.chorus,
          began: res.began,
          ended: res.ended,
          fresh: res.fresh,
          extra: res.extra,
        });
      } else {
        throw new Error(`Unknown action op "${act.op}" at tick ${tick}`);
      }
      if (g.over) break;
    }
    if (g.over) break;
    if (ai >= actions.length && !g.over) {
      // No more actions supplied; stop without spinning to maxTicks
      break;
    }
    rules.step(g);
    tick++;
  }

  const snapshot = extractStateSnapshot(g, tick);
  const hash = hashStateSnapshot(snapshot);
  return { g, ticks: tick, snapEvents, snapshot, hash };
}

export function doubleRunVerify(rules, config, actions) {
  const r1 = replayActions(rules, config, actions);
  const r2 = replayActions(rules, config, actions);
  if (r1.hash !== r2.hash) {
    throw new Error(`Determinism check FAILED: ${r1.hash} !== ${r2.hash}`);
  }
  return { ...r1, verified_double_run: true };
}
