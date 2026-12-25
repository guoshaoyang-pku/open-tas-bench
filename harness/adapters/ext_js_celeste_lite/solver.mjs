import fs from "node:fs";
import path from "node:path";
import { LANTERN_X, STATION_ROOMS, SUMMIT, buildChapter } from "./core/chapter/rooms.mjs";
import { PLAYER_CONFIG, WORLD } from "./core/constants.mjs";
import { TILE_SOLID } from "./core/grid.mjs";
import { Player } from "./core/player/Player.mjs";
import { DT, decodeAction, encodeRle, isOutOfBounds, isRoomCleared, runRoom } from "./adapter.mjs";

const f32 = Math.fround;

// Obstacle-aware 2D BFS tile distance field from room exit to every reachable tile
export function buildDistanceField(room, meta, world) {
  const bx = Math.floor(room.bounds.x / WORLD.tile);
  const by = Math.floor(room.bounds.y / WORLD.tile);
  const bw = Math.floor(room.bounds.w / WORLD.tile);
  const bh = Math.floor(room.bounds.h / WORLD.tile);

  const blocked = new Uint8Array(bw * bh);
  for (let ly = 0; ly < bh; ly++) {
    for (let lx = 0; lx < bw; lx++) {
      const wx = bx + lx;
      const wy = by + ly;
      if (wx >= 0 && wx < world.cols && wy >= 0 && wy < world.rows) {
        if (world.data[wy * world.cols + wx] === TILE_SOLID) {
          blocked[ly * bw + lx] = 1;
        }
      }
    }
  }
  // Mark spike cells as high-cost / blocked for guidance
  const spikeSet = new Set();
  for (const sp of world.spikes) {
    const sx = Math.floor(sp.x / WORLD.tile) - bx;
    const sy = Math.floor(sp.y / WORLD.tile) - by;
    if (sx >= 0 && sx < bw && sy >= 0 && sy < bh) {
      spikeSet.add(sy * bw + sx);
    }
  }

  const dist = new Int32Array(bw * bh).fill(1e9);
  const qx = new Int32Array(bw * bh * 2);
  const qy = new Int32Array(bw * bh * 2);
  let head = 0, tail = 0;

  const push = (lx, ly, d) => {
    if (lx < 0 || lx >= bw || ly < 0 || ly >= bh) return;
    const idx = ly * bw + lx;
    if (blocked[idx] || dist[idx] <= d) return;
    dist[idx] = d;
    qx[tail] = lx;
    qy[tail] = ly;
    tail++;
  };

  if (meta.id === SUMMIT.id) {
    const gx = Math.min(bw - 1, Math.floor(LANTERN_X / WORLD.tile));
    for (let ly = 0; ly < bh; ly++) push(gx, ly, 0);
  } else if (meta.shaft) {
    const [sc, sw] = meta.shaft;
    for (let lx = sc; lx < Math.min(bw, sc + sw); lx++) push(lx, 0, 0);
  } else {
    for (let ly = 0; ly < bh; ly++) push(bw - 1, ly, 0);
  }

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (head < tail) {
    const x = qx[head];
    const y = qy[head];
    head++;
    const d = dist[y * bw + x];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= bw || ny < 0 || ny >= bh) continue;
      const nidx = ny * bw + nx;
      if (blocked[nidx]) continue;
      const nd = d + (spikeSet.has(nidx) ? 4 : 1);
      if (nd < dist[nidx]) {
        dist[nidx] = nd;
        qx[tail] = nx;
        qy[tail] = ny;
        tail++;
      }
    }
  }

  return (worldX, worldY) => {
    const lx = Math.max(0, Math.min(bw - 1, Math.floor(worldX / WORLD.tile) - bx));
    const ly = Math.max(0, Math.min(bh - 1, Math.floor(worldY / WORLD.tile) - by));
    const d = dist[ly * bw + lx];
    if (d < 1e8) return d;
    if (meta.id === SUMMIT.id) return Math.abs(room.bounds.x + LANTERN_X - worldX) / 8;
    if (meta.shaft) return (worldY - room.bounds.y) / 8;
    return (room.bounds.x + room.bounds.w - worldX) / 8;
  };
}

// Macro-actions for guided beam search (each plays a short sequence of frames)
const GROUND_MACROS = [
  ["R", 8], ["R", 4],
  ["RJ", 10], ["RJ", 14], ["RJ", 6],
  ["RX", 8], ["RXU", 8], ["UX", 8], ["RDX", 6],
  ["L", 8], ["LJ", 10], ["LXU", 8],
  ["", 4], ["RGU", 10], ["LGU", 10],
];
const AIR_DASH_MACROS = [
  ["R", 6], ["RJ", 8], ["RX", 8], ["RXU", 8], ["UX", 8], ["LXU", 8], ["LX", 8], ["RXD", 6],
  ["L", 6], ["LJ", 8], ["RGU", 10], ["LGU", 10], ["", 4],
];
const AIR_NODASH_MACROS = [
  ["R", 6], ["RJ", 8], ["R", 12],
  ["L", 6], ["LJ", 8],
  ["RGU", 10], ["LGU", 10], ["U", 8], ["", 4],
];

function evalPrefix(chapter, room, meta, spawn, prefix) {
  const player = new Player(spawn.x, spawn.y, chapter.world, PLAYER_CONFIG);
  // Reset refills inside world to active
  for (const r of chapter.world.refills) {
    r.active = true;
    r.collidable = true;
    r.respawnTimer = 0;
  }
  let freezeTimer = 0;
  let timeSeconds = 0;
  let prevCode = "";
  let snap = player.getSnapshot();
  for (let i = 0; i < prefix.length; i++) {
    const code = prefix[i];
    const input = decodeAction(code, prevCode);
    prevCode = code;
    if (freezeTimer > 0) {
      freezeTimer = f32(Math.max(0, f32(freezeTimer - f32(DT))));
    } else {
      timeSeconds += DT;
      chapter.world.update(DT, timeSeconds);
      player.update(DT, input);
      const freeze = player.consumeFreezeRequest();
      if (freeze > 0) freezeTimer = f32(freeze);
      player.consumeEffects();
    }
    snap = player.getSnapshot();
    if (snap.dead || isOutOfBounds(meta, room, snap)) {
      return { dead: true, cleared: false, ticks: i + 1, snap };
    }
    if (isRoomCleared(meta, room, snap)) {
      return { dead: false, cleared: true, ticks: i + 1, snap };
    }
  }
  return { dead: false, cleared: false, ticks: prefix.length, snap };
}

export function beamSolveRoom(roomId, opts = {}) {
  const beamWidth = opts.beamWidth ?? 120;
  const maxTicks = opts.maxTicks ?? 360;
  const maxRounds = opts.maxRounds ?? 65;

  const chapter = buildChapter();
  const roomIndex = STATION_ROOMS.findIndex((r) => r.id === roomId);
  const meta = STATION_ROOMS[roomIndex];
  const room = chapter.rooms[roomIndex];
  const spawn = room.checkpoint;
  const distFn = buildDistanceField(room, meta, chapter.world);

  let beam = [{ actions: [], snap: evalPrefix(chapter, room, meta, spawn, []).snap, score: distFn(spawn.x, spawn.y) }];
  let bestClear = null;
  const seen = new Map();

  for (let round = 0; round < maxRounds && beam.length > 0; round++) {
    const nextMap = new Map();
    for (const node of beam) {
      if (bestClear && node.actions.length >= bestClear.ticks) continue;
      if (node.actions.length >= maxTicks) continue;
      const macros = node.snap.onGround
        ? GROUND_MACROS
        : node.snap.dashesLeft > 0
          ? AIR_DASH_MACROS
          : AIR_NODASH_MACROS;

      for (const [code, len] of macros) {
        const actions = node.actions.slice();
        for (let k = 0; k < len; k++) actions.push(code);
        const res = evalPrefix(chapter, room, meta, spawn, actions);
        if (res.dead) continue;
        if (res.cleared) {
          const trimmed = actions.slice(0, res.ticks);
          if (!bestClear || res.ticks < bestClear.ticks) {
            bestClear = { cleared: true, ticks: res.ticks, actions: trimmed, snap: res.snap };
          }
          continue;
        }
        if (bestClear && res.ticks >= bestClear.ticks) continue;

        const s = res.snap;
        const bucket = [
          Math.round(s.centerX / 4),
          Math.round(s.centerY / 4),
          Math.round(s.vx / 45),
          Math.round(s.vy / 45),
          s.dashesLeft,
          s.onGround ? 1 : 0,
        ].join(",");

        const d = distFn(s.centerX, s.centerY);
        const prevSeen = seen.get(bucket);
        if (prevSeen !== undefined && prevSeen <= res.ticks) continue;
        seen.set(bucket, res.ticks);

        // Favor lower obstacle-aware BFS distance + slightly faster ticks + dashesLeft + forward vx
        const h = d - (s.dashesLeft > 0 ? 0.6 : 0) + res.ticks * 0.04;
        const prevNext = nextMap.get(bucket);
        if (!prevNext || h < prevNext.score) {
          nextMap.set(bucket, { actions, snap: s, score: h });
        }
      }
    }

    const candidates = [...nextMap.values()];
    candidates.sort((a, b) => a.score - b.score);
    beam = candidates.slice(0, beamWidth);

    // Stop early once we have a clear and all remaining beam states are close/slower
    if (bestClear && beam.length > 0) {
      const minLen = Math.min(...beam.map((n) => n.actions.length));
      if (minLen >= bestClear.ticks - 4) break;
    }
  }
  return bestClear;
}

// Frame-exact local optimizer: compresses runs, shifts transitions, tries super/hyper dashes
export function tightenActions(roomId, initialActions, opts = {}) {
  const passes = opts.passes ?? 3;
  const chapter = buildChapter();
  const roomIndex = STATION_ROOMS.findIndex((r) => r.id === roomId);
  const meta = STATION_ROOMS[roomIndex];
  const room = chapter.rooms[roomIndex];
  const spawn = room.checkpoint;

  let cur = initialActions.slice();
  let curRes = evalPrefix(chapter, room, meta, spawn, cur);
  if (!curRes.cleared) return { actions: cur, ticks: cur.length, cleared: false };
  cur = cur.slice(0, curRes.ticks);
  let bestTicks = curRes.ticks;

  const trySeq = (seq) => {
    if (seq.length >= bestTicks + 12) return false;
    const r = evalPrefix(chapter, room, meta, spawn, seq);
    if (r.cleared && !r.dead && r.ticks < bestTicks) {
      cur = seq.slice(0, r.ticks);
      bestTicks = r.ticks;
      return true;
    }
    return false;
  };

  for (let p = 0; p < passes; p++) {
    let improved = false;
    // 1. Run-length compression: trim 1,2,4 ticks from each RLE run
    const runs = [];
    for (const a of cur) {
      if (runs.length && runs[runs.length - 1][0] === a) runs[runs.length - 1][1]++;
      else runs.push([a, 1]);
    }
    for (let i = 0; i < runs.length; i++) {
      for (const delta of [4, 2, 1]) {
        if (runs[i][1] <= delta) continue;
        const candRuns = runs.map((x) => [x[0], x[1]]);
        candRuns[i][1] -= delta;
        const seq = [];
        for (const [c, n] of candRuns) for (let k = 0; k < n; k++) seq.push(c);
        if (trySeq(seq)) {
          runs[i][1] -= delta;
          improved = true;
          break;
        }
      }
    }
    // 2. Replace neutral/wait ticks with directional hold toward exit
    const dirCode = meta.shaft ? "U" : "R";
    for (let i = 0; i < cur.length; i++) {
      if (cur[i] === "") {
        const seq = cur.slice();
        seq[i] = dirCode;
        if (trySeq(seq)) {
          improved = true;
          break;
        }
      }
    }
    // 3. Try shifting jump/dash triggers earlier by replacing 1..2 ticks before with the trigger
    for (let i = 2; i < cur.length; i++) {
      if (cur[i] !== cur[i - 1] && (cur[i].includes("J") || cur[i].includes("X"))) {
        const seq = cur.slice();
        seq.splice(i - 1, 1);
        if (trySeq(seq)) {
          improved = true;
        }
      }
    }
    // 4. Try deleting single ticks every 3 ticks (greedy frame shave)
    if (!improved && p === 0) {
      for (let i = 0; i < cur.length; i += 2) {
        const seq = cur.slice();
        seq.splice(i, 1);
        if (trySeq(seq)) {
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  return { actions: cur, ticks: bestTicks, cleared: true };
}
