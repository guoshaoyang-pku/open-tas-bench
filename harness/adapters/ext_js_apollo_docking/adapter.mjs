import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const GAME_ID = "ext_js_apollo_docking";
export const UPSTREAM_REPO = "https://github.com/gcgarriga/apollo-docking-game";
export const UPSTREAM_SHA = "c356dbf9397c27a2df1fac8e21357f75f788316d";
export const UPSTREAM_LICENSE = "MIT";
export const DEFAULT_GAME_PATH = "/tmp/open-tas-ext-batch22/apollo-docking-game/game.js";
export const BASE_EPOCH_MS = 1700000000000;

export function mulberry32(seed) {
  let a = (Number(seed) >>> 0);
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function withDeterministicShims(seed, fn) {
  const origRandom = Math.random;
  const origDateNow = Date.now;
  const prng = mulberry32(seed);
  let rngCalls = 0;
  let nowMs = BASE_EPOCH_MS;

  Math.random = () => {
    rngCalls += 1;
    return prng();
  };
  Date.now = () => nowMs;

  const setTick = (tick, fps) => {
    nowMs = Math.round(BASE_EPOCH_MS + (tick * 1000) / fps);
  };
  const getRngCalls = () => rngCalls;

  try {
    return fn({ setTick, getRngCalls, getNowMs: () => nowMs });
  } finally {
    Math.random = origRandom;
    Date.now = origDateNow;
  }
}

export function decodeAction(action) {
  const s = typeof action === "string" ? action : "";
  return {
    ArrowUp: s.includes("U"),
    ArrowDown: s.includes("D"),
    ArrowLeft: s.includes("L"),
    ArrowRight: s.includes("R"),
  };
}

export function encodeAction(keys) {
  let out = "";
  if (keys.ArrowUp) out += "U";
  if (keys.ArrowDown) out += "D";
  if (keys.ArrowLeft) out += "L";
  if (keys.ArrowRight) out += "R";
  return out.length > 0 ? out : "N";
}

export function sha256Hex(payload) {
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

let cachedGameMod = null;
let cachedGamePath = null;

export async function loadGameModule(gamePath = DEFAULT_GAME_PATH) {
  const resolved = path.resolve(gamePath);
  if (cachedGameMod && cachedGamePath === resolved) return cachedGameMod;
  cachedGameMod = await import(pathToFileURL(resolved).href);
  cachedGamePath = resolved;
  return cachedGameMod;
}

export async function runReplay(actions, seed = 42, options = {}) {
  const gameMod = await loadGameModule(options.gamePath || DEFAULT_GAME_PATH);
  const {
    TARGET_FPS,
    CSM_SPEED,
    createLM,
    createCSM,
    checkDockingCollision,
    calculateScore,
  } = gameMod;

  const dt = 1 / TARGET_FPS;
  const t0 = process.hrtime.bigint();

  const result = withDeterministicShims(seed, ({ setTick, getRngCalls }) => {
    setTick(0, TARGET_FPS);
    const lm = createLM({ fuel: 100, rcsScale: 1 });
    const csm = createCSM({ speed: CSM_SPEED });
    const initialCsmX = csm.x;
    const initialLm = { x: lm.x, y: lm.y, vx: lm.vx, vy: lm.vy, fuel: lm.fuel };

    const trace = crypto.createHash("sha256");
    trace.update(
      `init|seed=${seed}|lm=${lm.x.toFixed(6)},${lm.y.toFixed(6)},${lm.vx.toFixed(6)},${lm.vy.toFixed(6)},${lm.fuel.toFixed(6)}|csm=${csm.x.toFixed(6)},${csm.y.toFixed(6)},${csm.speed.toFixed(6)}\n`
    );

    let outcome = "timeout";
    let docked = false;
    let damage = 0;
    let relVx = Math.abs(lm.vx - csm.speed);
    let relVy = Math.abs(lm.vy);
    let ticks = 0;
    let maxFuelUsed = 0;
    let csmCloseApproaches = 0;

    const maxTicks = options.maxTicks ?? actions.length;
    for (let i = 0; i < maxTicks; i++) {
      ticks = i + 1;
      setTick(ticks, TARGET_FPS);
      const act = i < actions.length ? actions[i] : "N";
      const keys = decodeAction(act);

      let eventOutcome = null;
      const status = lm.update(
        keys,
        "playing",
        {
          onCrash: () => {
            eventOutcome = "crashed";
          },
          onFuelDepleted: () => {
            eventOutcome = "fuel_depleted";
          },
        },
        dt
      );
      csm.update(dt);

      if (status === "crashed") {
        outcome = eventOutcome || "crashed";
        damage = 1;
      } else if (status === "fuel_depleted") {
        outcome = eventOutcome || "fuel_depleted";
        damage = 1;
      } else if (status === "flying") {
        const col = checkDockingCollision(lm, csm, null);
        if (col.type === "docking_success") {
          outcome = "docking_success";
          docked = true;
          damage = 0;
          relVx = col.relVx;
          relVy = col.relVy;
        } else if (col.type === "docking_failed_velocity") {
          outcome = "docking_failed_velocity";
          damage = 1;
          relVx = col.relVx;
          relVy = col.relVy;
        } else if (col.type === "collision_wrong_angle") {
          outcome = "collision_wrong_angle";
          damage = 1;
        }
      }

      if (Math.abs(lm.x - csm.x) < 60 && Math.abs(lm.y - csm.y) < 60) {
        csmCloseApproaches += 1;
      }

      trace.update(
        `${ticks}|${act}|${lm.x.toFixed(6)},${lm.y.toFixed(6)},${lm.vx.toFixed(6)},${lm.vy.toFixed(6)},${lm.fuel.toFixed(6)}|${csm.x.toFixed(6)}|${status}|${outcome}\n`
      );

      maxFuelUsed = 100 - lm.fuel;
      if (outcome !== "timeout") {
        break;
      }
    }

    if (!docked) {
      relVx = Math.abs(lm.vx - csm.speed);
      relVy = Math.abs(lm.vy);
    }

    const timeElapsedMs = Math.round((ticks * 1000) / TARGET_FPS);
    const impactSpeed = Math.hypot(relVx, relVy);
    const score = docked ? calculateScore(lm.fuel, timeElapsedMs, relVx, relVy) : 0;

    trace.update(
      `end|outcome=${outcome}|ticks=${ticks}|timeMs=${timeElapsedMs}|fuel=${lm.fuel.toFixed(6)}|relVx=${relVx.toFixed(6)}|relVy=${relVy.toFixed(6)}|score=${score}|rng=${getRngCalls()}\n`
    );

    return {
      seed,
      tick_rate_hz: TARGET_FPS,
      outcome,
      docked,
      damage,
      ticks,
      time_elapsed_ms: timeElapsedMs,
      initial_csm_x: Number(initialCsmX.toFixed(6)),
      initial_lm: initialLm,
      final_lm: {
        x: Number(lm.x.toFixed(6)),
        y: Number(lm.y.toFixed(6)),
        vx: Number(lm.vx.toFixed(6)),
        vy: Number(lm.vy.toFixed(6)),
        fuel: Number(lm.fuel.toFixed(6)),
      },
      final_csm_x: Number(csm.x.toFixed(6)),
      remaining_fuel: Number(lm.fuel.toFixed(6)),
      fuel_used: Number(maxFuelUsed.toFixed(6)),
      rel_vx: Number(relVx.toFixed(6)),
      rel_vy: Number(relVy.toFixed(6)),
      impact_velocity: Number(impactSpeed.toFixed(6)),
      score,
      rng_calls: getRngCalls(),
      csm_close_approaches: csmCloseApproaches,
      determinism_hash: "sha256:" + trace.digest("hex"),
      actions_sha256: sha256Hex(JSON.stringify(actions.slice(0, ticks))),
    };
  });

  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  result.elapsed_sec = Number(elapsedSec.toFixed(6));
  return result;
}

export async function doubleRunVerify(actions, seed = 42, options = {}) {
  const r1 = await runReplay(actions, seed, options);
  const r2 = await runReplay(actions, seed, options);
  const match =
    r1.determinism_hash === r2.determinism_hash &&
    r1.outcome === r2.outcome &&
    r1.ticks === r2.ticks &&
    r1.remaining_fuel === r2.remaining_fuel &&
    r1.score === r2.score;
  return { match, run1: r1, run2: r2 };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const getArg = (name, def = null) => {
    const idx = args.indexOf(name);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : def;
  };
  const replayPath = getArg("--replay");
  const verify = args.includes("--verify");
  if (!replayPath) {
    console.error("Usage: node adapter.mjs --replay <path.json> [--verify]");
    process.exit(1);
  }
  const fs = await import("node:fs");
  const replay = JSON.parse(fs.readFileSync(replayPath, "utf8"));
  if (verify) {
    const { match, run1, run2 } = await doubleRunVerify(replay.actions, replay.rng_seed);
    console.log(JSON.stringify({ match, hash1: run1.determinism_hash, hash2: run2.determinism_hash, outcome: run1.outcome, ticks: run1.ticks, remaining_fuel: run1.remaining_fuel, impact_velocity: run1.impact_velocity, score: run1.score }, null, 2));
    if (!match || (replay.determinism_hash && replay.determinism_hash !== run1.determinism_hash)) {
      console.error("DETERMINISM_MISMATCH");
      process.exit(2);
    }
  } else {
    const r = await runReplay(replay.actions, replay.rng_seed);
    console.log(JSON.stringify(r, null, 2));
  }
}
