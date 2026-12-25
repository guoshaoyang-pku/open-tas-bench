/**
 * Headless deterministic pure TRUE-TAS adapter for triqui/triqui-engine
 * Upstream SHA: 24450a1cc3ce3926acf2dd22c6d579a55df250c7 (MIT)
 * Fixed step: 120 Hz (1/120 s), 0 RNG, 0 wall-clock calls in src/.
 */
import crypto from "node:crypto";
import { TriquiWorld, TriquiEngine } from "./upstream/triqui.js";

export const GAME_ID = "ext_js_triqui_engine";
export const UPSTREAM_REPO = "https://github.com/triqui/triqui-engine";
export const COMMIT_SHA = "24450a1cc3ce3926acf2dd22c6d579a55df250c7";
export const UPSTREAM_LICENSE = "MIT";
export const TICK_RATE_HZ = 120;
export const TILE_SIZE = 32;
export const PLAYER_W = 20;
export const PLAYER_H = 28;

export const ROOMS = {
  minimal: {
    id: "minimal",
    source: "examples/minimal.js",
    tileSize: 32,
    legend: [
      "####################",
      "#..................#",
      "#..................#",
      "#.............###..#",
      "#..................#",
      "#.........###......#",
      "#..................#",
      "#.....###..........#",
      "#..................#",
      "#.###..............#",
      "#..................#",
      "####################",
    ],
    definitions: {},
    tuning: {},
    spawn: { x: 40, y: 324 },
    // Stand on top ledge (row 3, cols 14..16 => x in [448, 544], feet y == 96)
    goal: { xMin: 448, xMax: 544, yMax: 96.5, requireGrounded: true, targetX: 496, targetY: 96 - PLAYER_H },
    maxTicks: 900,
    waypoints: [
      { x: 96, y: 288 - PLAYER_H },
      { x: 224, y: 224 - PLAYER_H },
      { x: 352, y: 160 - PLAYER_H },
      { x: 496, y: 96 - PLAYER_H },
    ],
  },
  dash: {
    id: "dash",
    source: "examples/dash.js",
    tileSize: 32,
    legend: [
      "#########################",
      "#.......................#",
      "#..###..................#",
      "#.......................#",
      "#.....####......####....#",
      "#.......................#",
      "#.......................#",
      "#..###.......###........#",
      "#.......................#",
      "#.......................#",
      "#........####.......###.#",
      "#.......................#",
      "#.......................#",
      "#.......................#",
      "#########################",
    ],
    definitions: {},
    tuning: {
      dashes: 2,
      dashSpeed: 520,
      dashTime: 0.14,
      dashCooldown: 0.2,
    },
    spawn: { x: 2 * 32, y: 14 * 32 - 28 },
    // Stand on top-left ledge (row 2, cols 3..5 => x in [96, 192], feet y == 64)
    goal: { xMin: 96, xMax: 192, yMax: 64.5, requireGrounded: true, targetX: 144, targetY: 64 - PLAYER_H },
    maxTicks: 1000,
    waypoints: [
      { x: 352, y: 320 - PLAYER_H },
      { x: 464, y: 224 - PLAYER_H },
      { x: 256, y: 128 - PLAYER_H },
      { x: 144, y: 64 - PLAYER_H },
    ],
  },
  walljump: {
    id: "walljump",
    source: "examples/walljump.js",
    tileSize: 32,
    legend: [
      "###############",
      "#.............#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#....#...#....#",
      "#.............#",
      "###############",
    ],
    definitions: {},
    tuning: {
      wallSlideSpeed: 90,
      wallJumpAway: 300,
      wallJumpUp: 520,
      wallJumpLock: 0.12,
    },
    spawn: { x: 7 * 32, y: 13 * 32 - 28 },
    // Climb out of the shaft and stand on top of left or right wall (row 2 => y == 64)
    goal: { xMin: 32, xMax: 448, yMax: 64.5, requireGrounded: true, targetX: 176, targetY: 64 - PLAYER_H },
    maxTicks: 800,
    waypoints: [
      { x: 224, y: 64 - PLAYER_H },
    ],
  },
  airjump: {
    id: "airjump",
    source: "examples/airjump.js",
    tileSize: 32,
    legend: [
      "#########################",
      "#.......................#",
      "#..................#....#",
      "#.......................#",
      "#............###........#",
      "#.......................#",
      "#.....###...............#",
      "#.......................#",
      "#................###....#",
      "#.......................#",
      "#...###.................#",
      "#.......................#",
      "#.........####..........#",
      "#.......................#",
      "#########################",
    ],
    definitions: {},
    tuning: {
      airJumps: 2,
      airJumpSpeed: 470,
    },
    spawn: { x: 2 * 32, y: 14 * 32 - 28 },
    // Stand on highest tile (row 2, col 19 => x in [608, 640], feet y == 64)
    goal: { xMin: 608, xMax: 640, yMax: 64.5, requireGrounded: true, targetX: 624, targetY: 64 - PLAYER_H },
    maxTicks: 900,
    waypoints: [
      { x: 176, y: 320 - PLAYER_H },
      { x: 240, y: 192 - PLAYER_H },
      { x: 432, y: 128 - PLAYER_H },
      { x: 624, y: 64 - PLAYER_H },
    ],
  },
  oneway: {
    id: "oneway",
    source: "examples/oneway.js",
    tileSize: 32,
    legend: [
      "###############",
      "#.............#",
      "#...=======...#",
      "#.............#",
      "#...=======...#",
      "#.............#",
      "#...=======...#",
      "#.............#",
      "#...=======...#",
      "#.............#",
      "#...=======...#",
      "#.............#",
      "#...=======...#",
      "#.............#",
      "###############",
    ],
    definitions: { 2: { oneWay: true } },
    tuning: {},
    spawn: { x: 7 * 32, y: 14 * 32 - 28 },
    // Stand on top one-way platform (row 2 => y == 64)
    goal: { xMin: 128, xMax: 352, yMax: 64.5, requireGrounded: true, targetX: 240, targetY: 64 - PLAYER_H },
    maxTicks: 700,
    waypoints: [
      { x: 240, y: 64 - PLAYER_H },
    ],
  },
};

function parseMap(legend) {
  return legend.map((row) =>
    [...row].map((ch) => (ch === "#" ? 1 : ch === "=" ? 2 : 0))
  );
}

export function createSim(roomId) {
  const room = ROOMS[roomId];
  if (!room) throw new Error(`Unknown room: ${roomId}`);
  const map = parseMap(room.legend);
  const world = new TriquiWorld({
    map,
    tileSize: room.tileSize,
    definitions: room.definitions,
  });
  const engine = new TriquiEngine(world, { step: 1 / TICK_RATE_HZ });
  const player = engine.spawn(
    room.spawn.x,
    room.spawn.y,
    PLAYER_W,
    PLAYER_H,
    room.tuning
  );
  const body = player.body;

  let ticks = 0;
  let deaths = 0;
  let prevJump = false;
  let prevDash = false;
  let crushed = false;
  const origOnCrush = body.onCrush;
  body.onCrush = () => {
    crushed = true;
    deaths += 1;
    if (origOnCrush) origOnCrush();
  };

  function applyAction(actionStr) {
    const a = actionStr || "_";
    const inp = player.input;
    inp.left = a.includes("L") ? 1 : 0;
    inp.right = a.includes("R") ? 1 : 0;
    inp.up = a.includes("U") ? 1 : 0;
    inp.down = a.includes("D") ? 1 : 0;
    const j = a.includes("J");
    const d = a.includes("X");
    inp.jump = j;
    inp.jumpPressed = j && !prevJump;
    inp.dash = d;
    inp.dashPressed = d && !prevDash;
    prevJump = j;
    prevDash = d;
  }

  function step(actionStr) {
    applyAction(actionStr);
    engine.accumulator = 0;
    engine.advance(engine.step);
    ticks += 1;
    if (body.crushed && !crushed) {
      crushed = true;
      deaths += 1;
    }
  }

  function isGoal() {
    const g = room.goal;
    const feetY = body.y + body.height;
    const cx = body.x + body.width * 0.5;
    if (feetY > g.yMax) return false;
    if (g.requireGrounded && !body.grounded) return false;
    if (cx < g.xMin - 4 || cx > g.xMax + 4) return false;
    return true;
  }

  function snapshot() {
    return {
      ticks,
      deaths,
      prevJump,
      prevDash,
      crushed,
      x: body.x,
      y: body.y,
      vx: body.velocityX,
      vy: body.velocityY,
      facing: body.facing,
      downX: body.downX,
      downY: body.downY,
      launched: body.launched,
      dropTimer: body.dropTimer,
      touchL: body.touching.left,
      touchR: body.touching.right,
      touchT: body.touching.top,
      touchB: body.touching.bottom,
      pTouchL: body.previouslyTouching.left,
      pTouchR: body.previouslyTouching.right,
      pTouchT: body.previouslyTouching.top,
      pTouchB: body.previouslyTouching.bottom,
      sinceGrounded: player.sinceGrounded,
      sincePressed: player.sincePressed,
      sinceWall: player.sinceWall,
      wallSide: player.wallSide,
      sliding: player.sliding,
      jumpsLeft: player.jumpsLeft,
      dashesLeft: player.dashesLeft,
      dashing: player.dashing,
      sinceDash: player.sinceDash,
      dashAlong: player.dashAlong,
      dashFall: player.dashFall,
      lockedFor: player.lockedFor,
      inJump: player.input.jump,
      inDash: player.input.dash,
      inLeft: player.input.left,
      inRight: player.input.right,
      inUp: player.input.up,
      inDown: player.input.down,
    };
  }

  function restore(s) {
    ticks = s.ticks;
    deaths = s.deaths;
    prevJump = s.prevJump;
    prevDash = s.prevDash;
    crushed = s.crushed;
    body.x = s.x;
    body.y = s.y;
    body.previousX = s.x;
    body.previousY = s.y;
    body.velocityX = s.vx;
    body.velocityY = s.vy;
    body.facing = s.facing;
    body.downX = s.downX;
    body.downY = s.downY;
    body.launched = s.launched;
    body.dropTimer = s.dropTimer;
    body.touching.left = s.touchL;
    body.touching.right = s.touchR;
    body.touching.top = s.touchT;
    body.touching.bottom = s.touchB;
    body.previouslyTouching.left = s.pTouchL;
    body.previouslyTouching.right = s.pTouchR;
    body.previouslyTouching.top = s.pTouchT;
    body.previouslyTouching.bottom = s.pTouchB;
    body.riding = null;
    body.contacts.length = 0;
    player.sinceGrounded = s.sinceGrounded;
    player.sincePressed = s.sincePressed;
    player.sinceWall = s.sinceWall;
    player.wallSide = s.wallSide;
    player.sliding = s.sliding;
    player.jumpsLeft = s.jumpsLeft;
    player.dashesLeft = s.dashesLeft;
    player.dashing = s.dashing;
    player.sinceDash = s.sinceDash;
    player.dashAlong = s.dashAlong;
    player.dashFall = s.dashFall;
    player.lockedFor = s.lockedFor;
    player.input.jump = s.inJump;
    player.input.dash = s.inDash;
    player.input.left = s.inLeft;
    player.input.right = s.inRight;
    player.input.up = s.inUp;
    player.input.down = s.inDown;
    player.input.jumpPressed = false;
    player.input.dashPressed = false;
    engine.refile(body);
  }

  function getState() {
    return {
      ticks,
      deaths,
      x: Number(body.x.toFixed(6)),
      y: Number(body.y.toFixed(6)),
      vx: Number(body.velocityX.toFixed(6)),
      vy: Number(body.velocityY.toFixed(6)),
      grounded: body.grounded,
      wallSide: player.wallSide,
      sliding: player.sliding,
      jumpsLeft: player.jumpsLeft,
      dashesLeft: player.dashesLeft,
      dashing: Number(player.dashing.toFixed(6)),
      facing: body.facing,
      state: player.state,
    };
  }

  return { room, world, engine, player, body, step, isGoal, snapshot, restore, getState };
}

export function replayActions(roomId, actions, stopAtGoal = true) {
  const t0 = process.hrtime.bigint();
  const sim = createSim(roomId);
  const hash = crypto.createHash("sha256");
  hash.update(`${GAME_ID}|${COMMIT_SHA}|${roomId}|${TICK_RATE_HZ}\n`);

  let cleared = false;
  let usedTicks = 0;
  for (let i = 0; i < actions.length; i++) {
    const a = actions[i];
    sim.step(a);
    usedTicks = i + 1;
    const b = sim.body;
    hash.update(
      `${usedTicks}:${a}:${b.x.toFixed(4)},${b.y.toFixed(4)},${b.velocityX.toFixed(3)},${b.velocityY.toFixed(3)},${b.grounded ? 1 : 0},${sim.player.dashesLeft},${sim.player.jumpsLeft},${sim.player.dashing > 0 ? 1 : 0}\n`
    );
    if (stopAtGoal && sim.isGoal()) {
      cleared = true;
      break;
    }
  }
  const finalState = sim.getState();
  hash.update(`FINAL:${JSON.stringify(finalState)}|CLEARED:${cleared}\n`);
  const elapsedSec = Number(process.hrtime.bigint() - t0) / 1e9;
  const actionsUsed = actions.slice(0, usedTicks);
  const actionsSha =
    "sha256:" + crypto.createHash("sha256").update(JSON.stringify(actionsUsed)).digest("hex");

  return {
    cleared,
    ticks: usedTicks,
    deaths: finalState.deaths,
    finalState,
    actionsUsed,
    determinismHash: "sha256:" + hash.digest("hex"),
    actionsSha256: actionsSha,
    elapsedSec: Number(elapsedSec.toFixed(6)),
  };
}
