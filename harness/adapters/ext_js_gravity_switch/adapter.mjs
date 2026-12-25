import crypto from "node:crypto";
import { GameEngine } from "./core/game/engine/GameEngine.ts";
import { LEVELS } from "./core/game/levels/levelData.ts";
import { validateLevel } from "./core/game/levels/levelValidator.ts";

export const GAME_ID = "ext_js_gravity_switch";
export const UPSTREAM_REPO = "ayushchauhan925/GravitySwitch";
export const UPSTREAM_COMMIT = "c8f3915dac";
export const UPSTREAM_COMMIT_FULL = "c8f3915dac4bfad19889917d20dbb01ea2ec4670";
export const UPSTREAM_LICENSE = "MIT";
export const TICK_RATE_HZ = 120;
export const FIXED_DT = 1 / TICK_RATE_HZ;
export const MAX_TICKS = 2400; // 20s @ 120 Hz
export const METRIC_LABEL =
  "Total simulation time in ms at 120 Hz fixed timestep (lower is better; move_count par tiebreak)";

export const CURATED_LEVEL_IDS = [3, 5, 8, 14, 15, 20, 27, 29];

export function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function getLevelById(id) {
  const lv = LEVELS.find((l) => l.id === id);
  if (!lv) throw new Error(`Unknown level id: ${id}`);
  return lv;
}

export function getCuratedLevels() {
  return CURATED_LEVEL_IDS.map((id) => {
    const lv = getLevelById(id);
    const v = validateLevel(lv);
    if (!v.valid) {
      throw new Error(`Level ${id} schema invalid: ${v.errors.join("; ")}`);
    }
    return {
      level: lv,
      level_id: `level_${String(lv.id).padStart(2, "0")}_${slugify(lv.name ?? `l${lv.id}`)}`,
    };
  });
}

export function authoredScheduleToTicks(solution) {
  return solution.map((step) => ({
    tick: Math.max(0, Math.ceil((step.atMs * TICK_RATE_HZ) / 1000 - 1e-9)),
    direction: step.direction,
  }));
}

export function formatAction(step) {
  return `tick=${step.tick} dir=${step.direction}`;
}

export function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

/**
 * Deterministic 120 Hz replay through upstream GameEngine.
 * schedule: Array<{ tick: number, direction: "up"|"down"|"left"|"right" }>
 */
export function simulateSchedule(level, schedule, maxTicks = MAX_TICKS, recordState = false) {
  const sorted = [...schedule]
    .filter((s) => Number.isInteger(s.tick) && s.tick >= 0)
    .sort((a, b) => a.tick - b.tick);

  const engine = new GameEngine(level);
  let idx = 0;
  let tick = 0;
  const trace = recordState ? [] : null;

  for (; tick < maxTicks; tick++) {
    while (idx < sorted.length && sorted[idx].tick <= tick) {
      engine.setGravity(sorted[idx].direction);
      idx++;
    }
    engine.step(FIXED_DT);

    if (recordState && (tick % 10 === 0 || engine.ball.status !== "playing")) {
      const b = engine.ball;
      trace.push(
        `${tick}:${b.position.x.toFixed(4)},${b.position.y.toFixed(4)},${b.velocity.x.toFixed(4)},${b.velocity.y.toFixed(4)},${b.gravity},${b.status}`
      );
    }

    if (engine.ball.status === "won" || engine.ball.status === "dead") {
      tick++;
      break;
    }
  }

  const snap = engine.getSnapshot();
  const total_ticks = tick;
  const total_sim_ms = Number(((total_ticks * 1000) / TICK_RATE_HZ).toFixed(3));
  const solved = snap.status === "won";

  const out = {
    solved,
    status: snap.status,
    total_ticks,
    total_sim_ms,
    move_count: snap.moveCount,
    final_ball_pos: {
      x: Number(snap.ball.position.x.toFixed(4)),
      y: Number(snap.ball.position.y.toFixed(4)),
    },
    final_ball_vel: {
      x: Number(snap.ball.velocity.x.toFixed(4)),
      y: Number(snap.ball.velocity.y.toFixed(4)),
    },
    schedule: sorted,
  };

  if (recordState) {
    const actions = sorted.map(formatAction);
    const actions_sha256 = sha256Hex(JSON.stringify(actions));
    const state_payload = JSON.stringify({
      status: out.status,
      total_ticks: out.total_ticks,
      move_count: out.move_count,
      final_ball_pos: out.final_ball_pos,
      final_ball_vel: out.final_ball_vel,
      trace,
    });
    const state_sha256 = sha256Hex(state_payload);
    const determinism_hash = sha256Hex(
      JSON.stringify({
        game_id: GAME_ID,
        commit_sha: UPSTREAM_COMMIT,
        level_num: level.id,
        tick_rate_hz: TICK_RATE_HZ,
        actions_sha256,
        state_sha256,
        total_ticks: out.total_ticks,
        total_sim_ms: out.total_sim_ms,
        move_count: out.move_count,
        solved: out.solved,
      })
    );
    out.actions = actions;
    out.actions_sha256 = actions_sha256;
    out.state_sha256 = state_sha256;
    out.determinism_hash = determinism_hash;
  }

  return out;
}
