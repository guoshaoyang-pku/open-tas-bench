import crypto from "node:crypto";
import { LANTERN_X, STATION_ROOMS, SUMMIT, buildChapter } from "./core/chapter/rooms.mjs";
import { PLAYER_CONFIG, SIMULATION_DT } from "./core/constants.mjs";
import { Player } from "./core/player/Player.mjs";

export const COMMIT_SHA = "61c5c3415d5c";
export const TICK_RATE_HZ = 60;
export const DT = SIMULATION_DT;
const f32 = Math.fround;

export function decodeAction(code, prev = "") {
  const has = (ch) => code.includes(ch);
  const ph = (ch) => prev.includes(ch);
  const x = (has("R") ? 1 : 0) - (has("L") ? 1 : 0);
  const y = (has("D") ? 1 : 0) - (has("U") ? 1 : 0);
  const jump = has("J");
  const prevJump = ph("J");
  const dash = has("X");
  const prevDash = ph("X");
  const crouchDash = has("C");
  const prevCrouchDash = ph("C");
  return {
    x,
    y,
    aimX: x,
    aimY: y,
    jump,
    jumpPressed: jump && !prevJump,
    jumpReleased: !jump && prevJump,
    dash,
    dashPressed: dash && !prevDash,
    crouchDash,
    crouchDashPressed: crouchDash && !prevCrouchDash,
    grab: has("G"),
  };
}

export function createRoomEnv(roomId) {
  const chapter = buildChapter();
  const roomIndex = STATION_ROOMS.findIndex((r) => r.id === roomId);
  if (roomIndex < 0) throw new Error(`Unknown room: ${roomId}`);
  const meta = STATION_ROOMS[roomIndex];
  const room = chapter.rooms[roomIndex];
  const spawn = room.checkpoint;
  if (!spawn) throw new Error(`Room ${roomId} has no checkpoint`);
  const player = new Player(spawn.x, spawn.y, chapter.world, PLAYER_CONFIG);
  return { chapter, world: chapter.world, room, meta, roomIndex, player, spawn };
}

export function isRoomCleared(meta, room, snap) {
  if (snap.dead) return false;
  if (meta.id === SUMMIT.id) {
    return snap.centerX >= room.bounds.x + LANTERN_X;
  }
  if (meta.shaft) {
    return snap.bottom <= room.bounds.y + 4 || snap.centerY < room.bounds.y;
  }
  return snap.centerX >= room.bounds.x + room.bounds.w;
}

export function isOutOfBounds(meta, room, snap) {
  // Falling out the bottom of the room kills the player
  if (snap.top > room.bounds.y + room.bounds.h + 16) return true;
  if (snap.right < room.bounds.x - 16) return true;
  return false;
}

export function hashState(snap, tick) {
  return [
    tick,
    snap.x.toFixed(4),
    snap.y.toFixed(4),
    snap.vx.toFixed(4),
    snap.vy.toFixed(4),
    snap.state,
    snap.facing,
    snap.onGround ? 1 : 0,
    snap.dashesLeft,
    snap.stamina.toFixed(2),
    snap.dead ? 1 : 0,
  ].join(",");
}

export function runRoom(roomId, actions, opts = {}) {
  const { chapter, world, room, meta, player } = createRoomEnv(roomId);
  const stopOnClear = opts.stopOnClear !== false;
  const stopOnDeath = opts.stopOnDeath !== false;
  const hasher = crypto.createHash("sha256");

  let freezeTimer = 0;
  let timeSeconds = 0;
  let prevCode = "";
  let deaths = 0;
  let cleared = false;
  let clearedTick = -1;
  let lastSnap = player.getSnapshot();

  for (let i = 0; i < actions.length; i++) {
    const code = actions[i];
    const input = decodeAction(code, prevCode);
    prevCode = code;

    if (freezeTimer > 0) {
      freezeTimer = f32(Math.max(0, f32(freezeTimer - f32(DT))));
    } else {
      timeSeconds += DT;
      world.update(DT, timeSeconds);
      player.update(DT, input);
      const freeze = player.consumeFreezeRequest();
      if (freeze > 0) freezeTimer = f32(freeze);
      player.consumeEffects();
    }

    lastSnap = player.getSnapshot();
    const oob = isOutOfBounds(meta, room, lastSnap);
    if (lastSnap.dead || oob) {
      deaths++;
      hasher.update(hashState(lastSnap, i + 1) + "\n");
      if (stopOnDeath) {
        return {
          roomId,
          cleared: false,
          dead: true,
          deaths,
          ticks: i + 1,
          snapshot: lastSnap,
          determinism_hash: "sha256:" + hasher.digest("hex"),
        };
      }
    } else {
      hasher.update(hashState(lastSnap, i + 1) + "\n");
    }

    if (isRoomCleared(meta, room, lastSnap)) {
      cleared = true;
      clearedTick = i + 1;
      if (stopOnClear) {
        return {
          roomId,
          cleared: true,
          dead: false,
          deaths,
          ticks: clearedTick,
          snapshot: lastSnap,
          determinism_hash: "sha256:" + hasher.digest("hex"),
        };
      }
    }
  }

  return {
    roomId,
    cleared,
    dead: lastSnap.dead,
    deaths,
    ticks: actions.length,
    snapshot: lastSnap,
    determinism_hash: "sha256:" + hasher.digest("hex"),
  };
}

export function runRoomRle(rle) {
  const actions = [];
  for (const part of rle.trim().split(/\s+/)) {
    const m = /^([LRUDJXCG]*)(\d+)$/.exec(part);
    if (!m) throw new Error(`Invalid RLE token: ${part}`);
    for (let i = 0; i < Number(m[2]); i++) actions.push(m[1]);
  }
  return actions;
}

export function encodeRle(actions) {
  if (!actions.length) return "";
  const out = [];
  let cur = actions[0];
  let count = 1;
  for (let i = 1; i < actions.length; i++) {
    if (actions[i] === cur) {
      count++;
    } else {
      out.push(`${cur}${count}`);
      cur = actions[i];
      count = 1;
    }
  }
  out.push(`${cur}${count}`);
  return out.join(" ");
}
