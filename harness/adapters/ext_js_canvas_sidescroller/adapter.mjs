// Headless deterministic fixed-dt (60 Hz) adapter for m2-md/canvas-side-scroller-from-scratch
// Directly drives compiled upstream src/logic.ts + src/engine/{vec,body,collide,world}.ts
import crypto from "node:crypto";
import { createBody } from "./upstream_js/engine/body.js";
import { World } from "./upstream_js/engine/world.js";
import {
  BUFFER,
  COYOTE,
  buoyancy,
  cutJump,
  followCamera,
  shouldJump,
} from "./upstream_js/logic.js";

export const GAME_ID = "ext_js_canvas_sidescroller";
export const UPSTREAM_REPO = "https://github.com/m2-md/canvas-side-scroller-from-scratch";
export const UPSTREAM_LICENSE = "MIT";
export const COMMIT_SHA = "2186b9f4a02c";
export const TICK_RATE_HZ = 60;
export const DT = 1 / TICK_RATE_HZ;
export const DEFAULT_LEVEL_ID = "breakfast_table";

// Full faithful input alphabet (L/R x jumpHeld; right overrides left in src/main.ts)
export const ACTIONS = ["N", "L", "R", "J", "LJ", "RJ"];

const ACTION_MAP = {
  N: { dir: 0, jump: false },
  L: { dir: -1, jump: false },
  R: { dir: 1, jump: false },
  J: { dir: 0, jump: true },
  LJ: { dir: -1, jump: true },
  RJ: { dir: 1, jump: true },
};

// Fixed standard 720p viewport (matches src/main.ts formula SCALE = Math.min(W, H) / 600)
const VIEW_W = 1280;
const VIEW_H = 720;
const S = Math.min(VIEW_W, VIEW_H) / 600; // 1.2
const groundY = VIEW_H * 0.68; // 489.6
const G = groundY / S; // 408

const START_X = 100 * S;
const START_Y = groundY - 190 * S;
const OLIVE_R = 18 * S;
const RUN_SPEED = 240 * S;
const JUMP_SPEED = 560 * S;

const TRAY_MIN = 620 * S;
const TRAY_MAX = 1090 * S;

const BOWL = {
  x: 1955 * S,
  w: 215 * S,
  surface: (G - 22) * S,
};

const WORLD_W = BOWL.x + BOWL.w + 120 * S;
const WORLD_BOTTOM = (G + 210) * S;

function inBowl(cx, b) {
  return cx > b.x && cx < b.x + b.w;
}

export function getLevelMeta(levelId = DEFAULT_LEVEL_ID) {
  if (levelId !== DEFAULT_LEVEL_ID) {
    throw new Error(`Unknown level_id: ${levelId}`);
  }
  return {
    level_id: DEFAULT_LEVEL_ID,
    view_w: VIEW_W,
    view_h: VIEW_H,
    scale: S,
    start_x: START_X,
    start_y: START_Y,
    bowl_x: BOWL.x,
    bowl_w: BOWL.w,
    bowl_surface: BOWL.surface,
    world_w: WORLD_W,
    world_bottom: WORLD_BOTTOM,
    tray_min: TRAY_MIN,
    tray_max: TRAY_MAX,
  };
}

export function createGame(levelId = DEFAULT_LEVEL_ID) {
  if (levelId !== DEFAULT_LEVEL_ID) {
    throw new Error(`Unknown level_id: ${levelId}`);
  }
  const world = new World(1000 * S);
  const olive = world.add(createBody(START_X, START_Y, OLIVE_R, { bounciness: 0 }));

  // Exact platform definitions from src/main.ts
  world.addRect({ x: 20 * S, y: G * S, w: 280 * S, h: 44 * S, vx: 0 }); // simit
  world.addRect({ x: 380 * S, y: (G - 36) * S, w: 190 * S, h: 30 * S, vx: 0 }); // cheese
  const tray = world.addRect({ x: 660 * S, y: (G - 10) * S, w: 210 * S, h: 26 * S, vx: 70 * S }); // kinematic tray
  world.addRect({ x: 1140 * S, y: (G - 62) * S, w: 210 * S, h: 34 * S, vx: 0 }); // plate
  world.addRect({ x: 1470 * S, y: (G - 18) * S, w: 250 * S, h: 44 * S, vx: 0 }); // simit
  world.addRect({ x: 1760 * S, y: (G + 10) * S, w: 180 * S, h: 80 * S, vx: 0 }); // table
  world.addRect({ x: 1950 * S, y: (G + 140) * S, w: 230 * S, h: 200 * S, vx: 0 }); // invisible bowl floor

  return {
    levelId,
    world,
    olive,
    tray,
    camX: 0,
    facing: 1,
    oliveAngle: 0,
    timeSinceGround: COYOTE + 1,
    timeSincePress: BUFFER + 1,
    prevJumpHeld: false,
    status: "playing", // "playing" | "won" | "lost"
    tick: 0,
  };
}

export function cloneGame(g) {
  const world = new World(1000 * S);
  const olive = {
    pos: { x: g.olive.pos.x, y: g.olive.pos.y },
    vel: { x: g.olive.vel.x, y: g.olive.vel.y },
    radius: g.olive.radius,
    invMass: g.olive.invMass,
    bounciness: g.olive.bounciness,
    grounded: g.olive.grounded,
  };
  world.bodies.push(olive);

  let tray = null;
  for (const r of g.world.rects) {
    const rc = { x: r.x, y: r.y, w: r.w, h: r.h, vx: r.vx };
    world.rects.push(rc);
    if (r === g.tray) tray = rc;
  }

  return {
    levelId: g.levelId,
    world,
    olive,
    tray,
    camX: g.camX,
    facing: g.facing,
    oliveAngle: g.oliveAngle,
    timeSinceGround: g.timeSinceGround,
    timeSincePress: g.timeSincePress,
    prevJumpHeld: g.prevJumpHeld,
    status: g.status,
    tick: g.tick,
  };
}

export function stepGame(g, action) {
  const cmd = ACTION_MAP[action];
  if (!cmd) throw new Error(`Invalid action: ${action}`);

  if (g.status === "playing") {
    // Rising / falling edge input semantics matching src/main.ts keydown/keyup
    if (cmd.jump && !g.prevJumpHeld) {
      g.timeSincePress = 0; // pressJump()
    }
    if (!cmd.jump && g.prevJumpHeld) {
      g.olive.vel.y = cutJump(g.olive.vel.y); // releaseJump()
    }
  }
  g.prevJumpHeld = cmd.jump;

  if (g.status === "playing") {
    if (cmd.dir !== 0) g.facing = cmd.dir;
    const targetVx = cmd.dir * RUN_SPEED;
    g.olive.vel.x += (targetVx - g.olive.vel.x) * Math.min(1, DT * 12);

    if (g.olive.grounded) g.timeSinceGround = 0;
    else g.timeSinceGround += DT;
    g.timeSincePress += DT;

    if (shouldJump({ timeSinceGround: g.timeSinceGround, timeSincePress: g.timeSincePress })) {
      g.olive.vel.y = -JUMP_SPEED;
      g.timeSincePress = BUFFER + 1;
      g.timeSinceGround = COYOTE + 1;
    }
  }

  if (g.status === "playing" || g.status === "won") {
    g.world.step(DT);

    // Moving tea tray patrol reversal
    if (g.tray.x < TRAY_MIN) {
      g.tray.x = TRAY_MIN;
      g.tray.vx = Math.abs(g.tray.vx);
    }
    if (g.tray.x + g.tray.w > TRAY_MAX) {
      g.tray.x = TRAY_MAX - g.tray.w;
      g.tray.vx = -Math.abs(g.tray.vx);
    }

    // Visual roll angle (tracked deterministically)
    g.oliveAngle += (g.olive.vel.x * DT) / g.olive.radius;

    // Camera follow & clamp
    g.camX = followCamera(g.camX, g.olive.pos.x, g.facing, VIEW_W, DT);
    g.camX = Math.max(0, Math.min(g.camX, WORLD_W - VIEW_W));

    // Oil bowl buoyancy + win check
    if (inBowl(g.olive.pos.x, BOWL) && g.olive.pos.y + g.olive.radius > BOWL.surface) {
      g.olive.vel.y = buoyancy(g.olive.pos.y, g.olive.vel.y, BOWL.surface, DT);
      if (g.status === "playing") g.status = "won";
    }

    // Fall loss check
    if (g.olive.pos.y - g.olive.radius > WORLD_BOTTOM) {
      g.status = "lost";
    }
  }

  g.tick += 1;
  return g;
}

export function snapshotState(g) {
  return {
    tick: g.tick,
    status: g.status,
    x: g.olive.pos.x,
    y: g.olive.pos.y,
    vx: g.olive.vel.x,
    vy: g.olive.vel.y,
    grounded: Boolean(g.olive.grounded),
    trayX: g.tray.x,
    trayVx: g.tray.vx,
    camX: g.camX,
    facing: g.facing,
    oliveAngle: g.oliveAngle,
    timeSinceGround: g.timeSinceGround,
    timeSincePress: g.timeSincePress,
    prevJumpHeld: g.prevJumpHeld,
  };
}

export function computeDeterminismHash(levelId, actions, finalSnapshot) {
  const payload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_state: finalSnapshot,
  });
  return "sha256:" + crypto.createHash("sha256").update(payload).digest("hex");
}

export function replayActions(levelId, actions) {
  const g = createGame(levelId);
  for (let i = 0; i < actions.length; i++) {
    stepGame(g, actions[i]);
    if (g.status === "won" || g.status === "lost") {
      // Stop strictly on terminal tick for exact action alignment
      break;
    }
  }
  const snap = snapshotState(g);
  const hash = computeDeterminismHash(levelId, actions, snap);
  return {
    cleared: g.status === "won",
    deaths: g.status === "lost" ? 1 : 0,
    ticks: g.tick,
    status: g.status,
    final_state: snap,
    determinism_hash: hash,
  };
}

export function rleActions(actions) {
  if (!actions.length) return "";
  const out = [];
  let cur = actions[0];
  let n = 1;
  for (let i = 1; i < actions.length; i++) {
    if (actions[i] === cur) n++;
    else {
      out.push(`${cur}${n}`);
      cur = actions[i];
      n = 1;
    }
  }
  out.push(`${cur}${n}`);
  return out.join(" ");
}
