import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const LUDRA_ROOT = process.env.LUDRA_ROOT || "/tmp/open-tas-ext-batch37/ersingvn__ludra";
export const COMMIT_SHA = "2787bb9a";
export const TICK_RATE_HZ = 60;

const gameModUrl = pathToFileURL(path.join(LUDRA_ROOT, "packages/cli/dist/game.js")).href;
const coreModUrl = pathToFileURL(path.join(LUDRA_ROOT, "packages/core/dist/index.js")).href;

const { openGame, InputScript, World } = await import(gameModUrl);
const core = await import(coreModUrl);
export { openGame, InputScript, World, core };

export const EXAMPLES = [
  {
    name: "clockwork-keep",
    slug: "clockwork_keep",
    gameId: "ext_js_ludra_clockwork_keep",
    levelId: "main",
    dimensions: 2,
    seeds: [1, 42],
    minScore: 4,
    maxFrames: 1800,
    baselineInputs:
      "right:1.3s, right+jump:0.45s, right:0.9s, right+jump:0.45s, right:0.9s, right+jump:0.45s, right:1.6s, wait:2.4s, right:0.6s, wait:3.6s, left:1.4s, left+jump:0.45s, left:0.95s, left+jump:0.45s, left:0.75s, wait:2.7s, left:2.2s",
    knownHintInputs: null,
    primaryDirs: ["right", "left"],
    metricLabel: "clear_frames",
    higherIsBetter: false,
  },
  {
    name: "key-quest",
    slug: "key_quest",
    gameId: "ext_js_ludra_key_quest",
    levelId: "main",
    dimensions: 2,
    seeds: [1, 42],
    minScore: 1,
    maxFrames: 1200,
    baselineInputs:
      "right:0.72s, wait:0.45s, right:1.6s, wait:1.6s, jump:0.45s, wait:0.6s, right:1.5s",
    knownHintInputs: "right:2.5s, jump:0.3s, right:56f",
    primaryDirs: ["right", "left"],
    metricLabel: "clear_frames",
    higherIsBetter: false,
  },
  {
    name: "moonlit-shrine",
    slug: "moonlit_shrine",
    gameId: "ext_js_ludra_moonlit_shrine",
    levelId: "main",
    dimensions: 3,
    seeds: [7, 42],
    minScore: 6,
    maxFrames: 1800,
    baselineInputs:
      "up:1.1s, up+jump:0.6s, up:0.9s, up+jump:0.6s, up:0.9s, up+jump:0.6s, up:0.9s, up+jump:0.6s, up:0.3s, right:0.5s, left:0.5s, wait:0.4s, up+jump:0.6s, up:0.8s, wait:0.5s, up+jump:0.6s, up:0.6s, wait:0.5s, up+jump:0.6s, up:0.5s, wait:0.5s, up+jump:0.6s, up:2.6s, right:0.6s, left:0.6s, up:0.8s",
    knownHintInputs: null,
    primaryDirs: ["up", "right", "left", "down"],
    metricLabel: "clear_frames",
    higherIsBetter: false,
  },
];

export function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function roundNum(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return v ?? null;
  return Math.round(v * 1e6) / 1e6;
}

export function cloneSceneWithSeed(scene, seed) {
  return {
    ...scene,
    world: {
      ...(scene.world || {}),
      seed,
    },
  };
}

export async function loadExample(exampleName) {
  const dir = path.join(LUDRA_ROOT, "examples", exampleName);
  return await openGame(dir);
}

/**
 * Convert an InputScript string like "right:1.3s, right+jump:0.45s" into
 * compact segment objects: [{ keys: ["right"], frames: 78 }, ...].
 */
export function parseSegments(inputStr) {
  const parts = inputStr.split(",").map((s) => s.trim()).filter(Boolean);
  const segments = [];
  for (const part of parts) {
    const [keyPart, durPart] = part.split(":").map((s) => s.trim());
    let frames = 1;
    if (durPart.endsWith("f")) {
      frames = Math.round(Number(durPart.slice(0, -1)));
    } else if (durPart.endsWith("s")) {
      frames = Math.round(Number(durPart.slice(0, -1)) * TICK_RATE_HZ);
    } else {
      frames = Math.round(Number(durPart));
    }
    const keys =
      !keyPart || keyPart === "wait" || keyPart === "none"
        ? []
        : keyPart.split("+").map((k) => k.trim()).filter(Boolean).sort();
    if (frames > 0) segments.push({ keys, frames });
  }
  return segments;
}

export function segmentsToInputString(segments) {
  return segments
    .filter((s) => s.frames > 0)
    .map((s) => `${s.keys.length ? s.keys.join("+") : "wait"}:${s.frames}f`)
    .join(", ");
}

/**
 * Convert segments into a canonical per-frame action list:
 * array of strings like "right", "right+jump", or "wait".
 */
export function segmentsToFrameActions(segments, maxFrames = Infinity) {
  const out = [];
  for (const seg of segments) {
    const label = seg.keys.length ? [...seg.keys].sort().join("+") : "wait";
    for (let i = 0; i < seg.frames && out.length < maxFrames; i++) {
      out.push(label);
    }
  }
  return out;
}

export function frameActionsToStringSegments(actions) {
  const segs = [];
  for (const a of actions) {
    const label = a || "wait";
    if (segs.length && segs[segs.length - 1].label === label) {
      segs[segs.length - 1].frames++;
    } else {
      segs.push({ label, frames: 1 });
    }
  }
  return segs.map((s) => `${s.label}:${s.frames}f`).join(", ");
}

export function canonicalSnapshot(world) {
  const entities = [];
  if (world.entities && typeof world.entities.values === "function") {
    for (const e of world.entities.values()) {
      entities.push({
        id: e.id,
        x: roundNum(e.x),
        y: roundNum(e.y),
        z: e.z !== undefined ? roundNum(e.z) : undefined,
        vx: roundNum(e.vx),
        vy: roundNum(e.vy),
        vz: e.vz !== undefined ? roundNum(e.vz) : undefined,
        grounded: Boolean(e.grounded),
        exists: e.exists !== false,
        state: e.state ? { ...e.state } : undefined,
      });
    }
    entities.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  } else if (world.player) {
    const p = world.player;
    entities.push({
      id: p.id || "player",
      x: roundNum(p.x),
      y: roundNum(p.y),
      z: p.z !== undefined ? roundNum(p.z) : undefined,
      vx: roundNum(p.vx),
      vy: roundNum(p.vy),
      vz: p.vz !== undefined ? roundNum(p.vz) : undefined,
      grounded: Boolean(p.grounded),
      exists: p.exists !== false,
    });
  }
  return {
    frame: world.frame,
    won: Boolean(world.won),
    lost: Boolean(world.lost),
    score: world.score ?? 0,
    deaths: world.deaths ?? 0,
    lives: world.lives ?? null,
    entities,
  };
}

export function runFrameActions(game, seed, actions, { stopOnWin = true, maxFrames = 3600 } = {}) {
  const seededScene = cloneSceneWithSeed(game.scene, seed);
  const world = new World(seededScene, { scripts: game.scripts });
  const limit = Math.min(actions.length, maxFrames);
  let wonFrame = null;
  for (let i = 0; i < limit; i++) {
    const label = actions[i];
    const set =
      !label || label === "wait" || label === "none"
        ? new Set()
        : new Set(label.split("+").filter(Boolean));
    world.step(set);
    if (world.won && wonFrame === null) {
      wonFrame = world.frame;
      if (stopOnWin) break;
    }
  }
  const snap = canonicalSnapshot(world);
  const hash = sha256(JSON.stringify(snap));
  return { world, snap, wonFrame, determinismHash: hash };
}

export function buildAndVerifyReplay({ game, example, solverId, seed, actions, notes, extra = {} }) {
  const run1 = runFrameActions(game, seed, actions, { stopOnWin: true, maxFrames: example.maxFrames });
  const effectiveFrames = run1.wonFrame ?? run1.snap.frame;
  const trimmedActions = actions.slice(0, effectiveFrames);

  // Double-run determinism verification from two fresh World instances
  const v1 = runFrameActions(game, seed, trimmedActions, { stopOnWin: false, maxFrames: effectiveFrames });
  const v2 = runFrameActions(game, seed, trimmedActions, { stopOnWin: false, maxFrames: effectiveFrames });
  const match =
    v1.determinismHash === v2.determinismHash &&
    v1.snap.won === v2.snap.won &&
    v1.snap.score === v2.snap.score &&
    v1.snap.deaths === v2.snap.deaths &&
    v1.snap.frame === v2.snap.frame;

  if (!match) {
    throw new Error(
      `Determinism mismatch for ${example.gameId} (${solverId}, seed=${seed}): ${v1.determinismHash} vs ${v2.determinismHash}`
    );
  }

  const actionsSha = sha256(JSON.stringify(trimmedActions));
  const solved = v1.snap.won === true && v1.snap.deaths === 0 && v1.snap.score >= example.minScore;

  return {
    schema_version: "1.0",
    game_id: example.gameId,
    commit_sha: COMMIT_SHA,
    level_id: example.levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: trimmedActions,
    final_score: effectiveFrames,
    frames_or_moves: effectiveFrames,
    metric_label: example.metricLabel,
    higher_is_better: example.higherIsBetter,
    determinism_hash: v1.determinismHash,
    actions_sha256: actionsSha,
    agent_id: `ext_js_ludra_${solverId}`,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: notes || "",
    extra: {
      upstream_repo: "ersingvn/ludra",
      example: example.name,
      dimensions: example.dimensions,
      solved,
      won: v1.snap.won,
      game_score: v1.snap.score,
      deaths: v1.snap.deaths,
      lives: v1.snap.lives,
      compact_inputs: frameActionsToStringSegments(trimmedActions),
      ...extra,
    },
  };
}
