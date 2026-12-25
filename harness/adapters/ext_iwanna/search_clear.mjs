/**
 * Deterministic search solver for a real 0-death warp clear of level 1 in
 * unmodified omicronrex/aiwana.html (50 Hz headless node:vm).
 *
 * Uses a fast bit-exact mirror of aiwana.html physics (parsed read-only from
 * DEFAULT_UPSTREAM_PATH) for waypoint-guided beam/A* search, then verifies
 * the resulting action trace with a double-run SHA-256 replay on the real
 * AiwanaAdapter (node:vm).
 *
 * Strict file isolation: writes ONLY submissions/runs/ext_iwanna_aiwana_level1_clear.json
 * when a 0-death warp clear is double-run SHA-256 verified.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AiwanaAdapter,
  DEFAULT_UPSTREAM_PATH,
  TICK_RATE_HZ,
  UPSTREAM_COMMIT_SHA,
} from "./aiwana_adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const OUT_PATH = path.join(REPO_ROOT, "submissions/runs/ext_iwanna_aiwana_level1_clear.json");

const ACTIONS = ["R", "RJ", "L", "LJ", "", "J"];

function intersectRect(r1, r2, offx, offy) {
  return !(
    r2.x >= r1.x + r1.width + offx ||
    r2.x + r2.width <= r1.x + offx ||
    r2.y >= r1.y + r1.height + offy ||
    r2.y + r2.height <= r1.y + offy
  );
}

function spikeHitcheck(sp, other) {
  if (!intersectRect(sp, other, 0, 0)) return false;
  if (sp.type === "^") {
    const w = Math.floor((other.y + other.height - sp.y) / 2 + 1) * 2;
    return intersectRect({ x: sp.x, y: sp.y, width: w, height: 32 }, other, 16 - w / 2, 0);
  }
  if (sp.type === "v") {
    const w = Math.floor(16 - (other.y - sp.y) / 2 + 1) * 2;
    return intersectRect({ x: sp.x, y: sp.y, width: w, height: 32 }, other, 16 - w / 2, 0);
  }
  if (sp.type === "<") {
    const h = Math.floor((other.x + other.width - sp.x) / 2 + 1) * 2;
    return intersectRect({ x: sp.x, y: sp.y, width: 32, height: h }, other, 0, 16 - h / 2);
  }
  if (sp.type === ">") {
    const h = Math.floor(16 - (other.x - sp.x) / 2 + 1) * 2;
    return intersectRect({ x: sp.x, y: sp.y, width: 32, height: h }, other, 0, 16 - h / 2);
  }
  return false;
}

function parseLevel1(upstreamPath = DEFAULT_UPSTREAM_PATH) {
  const html = fs.readFileSync(upstreamPath, "utf8");
  const m = html.match(/levels=\[[\s\S]*?\];/);
  if (!m) throw new Error("Could not parse levels array from aiwana.html");
  // eslint-disable-next-line no-eval
  const levels = eval(m[0].replace(/^levels=/, ""));
  const data = levels[1];

  const walls = [];
  const spikes = [];
  const platforms = [];
  let warp = null;
  let spawn = null;

  for (let i = 0; i < 25 * 19; i++) {
    const c = data.charAt(i);
    const cx = (i % 25) * 32;
    const cy = Math.floor(i / 25) * 32;
    if (c === "#" || c === "%") walls.push({ x: cx, y: cy, width: 32, height: 32 });
    else if (c === "~") platforms.push({ x: cx, y: cy, width: 32, height: 8, hsp: 2 });
    else if (c === "^" || c === "v" || c === "<" || c === ">") {
      spikes.push({ type: c, x: cx, y: cy, width: 32, height: 32 });
    } else if (c === "w") warp = { x: cx, y: cy, width: 32, height: 32 };
    else if (c === "p") spawn = { x: cx + 16, y: cy + 11 };
  }
  // Upstream loadLevel(1) extra spike:
  // if (number==1) spikes.push(new SpikeDown(352,176));
  spikes.push({ type: "v", x: 352, y: 176, width: 32, height: 32 });

  return { walls, spikes, platforms, warp, spawn };
}

function makeFastWorld(levelData) {
  const { walls, spikes, platforms: initPlats, warp, spawn } = levelData;

  function findWall(rect, offx, offy) {
    for (let i = 0; i < walls.length; i++) {
      const coll = walls[i];
      if (intersectRect(rect, coll, offx, offy)) return coll;
    }
    return null;
  }

  // Precompute platform trajectories up to MAX_TICKS (platforms are purely deterministic).
  const MAX_TICKS = 4000;
  const platStates = [];
  const curPlats = initPlats.map((p) => ({ x: p.x, y: p.y, width: 32, height: 8, hsp: p.hsp }));
  for (let t = 0; t <= MAX_TICKS; t++) {
    // Store state AFTER platform update for tick t (0-indexed: step t updates platforms first).
    platStates.push(curPlats.map((p) => ({ x: p.x, y: p.y, width: 32, height: 8, hsp: p.hsp })));
    for (let i = 0; i < curPlats.length; i++) {
      const p = curPlats[i];
      if (findWall(p, p.hsp, 0)) p.hsp = -p.hsp;
      p.x += p.hsp;
    }
  }

  function initialState() {
    return {
      tick: 0,
      x: spawn.x,
      y: spawn.y,
      vsp: 0,
      jump: 0,
      djump: 0,
      uplk: 1,
      onplatform: 0,
      dead: 0,
      finished: 0,
      prevL: 0,
      prevR: 0,
      prevJ: 0,
    };
  }

  function stepState(st, act) {
    const nextTick = st.tick + 1;
    if (nextTick >= platStates.length) return null;
    const plats = platStates[nextTick];

    // Upstream aiwana.html clears vkLeft/vkRight/vkUp at the END of systemUpdate(),
    // so keyup leaves the key latched high for 1 tick (effective = rawNow || rawPrev).
    const rawL = act.includes("L") ? 1 : 0;
    const rawR = act.includes("R") ? 1 : 0;
    const rawJ = act.includes("J") ? 1 : 0;
    const vkLeft = rawL || st.prevL ? 1 : 0;
    const vkRight = rawR || st.prevR ? 1 : 0;
    const vkUp = rawJ || st.prevJ ? 1 : 0;

    let x = st.x;
    let y = st.y;
    let vsp = st.vsp;
    let jump = st.jump;
    let djump = st.djump;
    let uplk = st.uplk;
    let onplatform = 0;
    const width = 11;
    const height = 21;

    const h = vkRight - vkLeft;
    const hsp = h * 3;
    x += hsp;

    let coll = findWall({ x, y, width, height }, 0, 0);
    if (coll) {
      if (x < coll.x) x = coll.x - width;
      else x = coll.x + coll.width;
    }

    if (vkUp) {
      if (!uplk) {
        uplk = 1;
        if (!jump || st.onplatform) {
          jump = 1;
          vsp = -8.5;
        } else if (djump) {
          djump = 0;
          vsp = -7;
        }
      }
    } else {
      if (jump && uplk && vsp < 0) vsp *= 0.45;
      uplk = 0;
    }

    if (jump) {
      vsp = Math.min(9.4, vsp + 0.4);
      y += vsp;
      coll = findWall({ x, y, width, height }, 0, 0);
      if (coll) {
        if (y < coll.y && vsp >= 0) jump = 0;
        else y = coll.y + coll.height;
        vsp = 0;
      }
    }

    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      if (intersectRect({ x, y, width, height }, p, 0, 1)) {
        onplatform = 1;
        x += p.hsp;
        const coll2 = findWall({ x, y, width, height }, 0, 0);
        if (coll2) {
          if (x < coll2.x) x = coll2.x - width;
          else x = coll2.x + coll2.width;
        }
        if (y + 12 - vsp / 2 <= p.y) {
          y = p.y - height;
          if (vsp >= 0) jump = 0;
          vsp = 0;
        }
      }
    }

    if (!jump) {
      djump = 1;
      coll = findWall({ x, y, width, height }, 0, 1);
      if (!coll) jump = 1;
      else y = coll.y - height;
    }

    const pRect = { x, y, width, height };
    const finished = intersectRect(pRect, warp, 0, 0) ? 1 : 0;

    let dead = 0;
    for (let i = 0; i < spikes.length; i++) {
      if (spikeHitcheck(spikes[i], pRect)) {
        dead = 1;
        break;
      }
    }

    return {
      tick: nextTick,
      x,
      y,
      vsp,
      jump,
      djump,
      uplk,
      onplatform,
      dead,
      finished,
      prevL: rawL,
      prevR: rawR,
      prevJ: rawJ,
    };
  }

  return { initialState, stepState, platStates, warp, spawn, spikes, walls };
}

function searchSegment(world, startNode, target, options = {}) {
  const beamWidth = options.beamWidth ?? 450;
  const maxSteps = options.maxSteps ?? 260;
  const acceptFn = options.acceptFn ?? ((st) => Math.hypot(st.x + 5.5 - target.x, st.y + 10.5 - target.y) <= (options.radius ?? 20));
  const scoreFn =
    options.scoreFn ??
    ((st) => {
      const dx = st.x + 5.5 - target.x;
      const dy = st.y + 10.5 - target.y;
      return Math.hypot(dx, dy) + (st.onplatform ? -2 : 0) - st.djump * 2;
    });
  const keepRegion = options.keepRegion ?? (() => true);

  let frontier = [startNode];
  const visited = new Set();

  function keyOf(st) {
    const qx = Math.round(st.x / 2);
    const qy = Math.round(st.y / 2);
    const qv = Math.round(st.vsp * 2);
    const p0 = world.platStates[st.tick]?.[0];
    const p1 = world.platStates[st.tick]?.[1];
    const pp = options.trackPlat === 0 ? `${Math.round((p0?.x ?? 0) / 8)}:${p0?.hsp ?? 0}` :
               options.trackPlat === 1 ? `${Math.round((p1?.x ?? 0) / 8)}:${p1?.hsp ?? 0}` : "";
    return `${qx},${qy},${qv},${st.jump},${st.djump},${st.uplk},${st.onplatform},${st.prevL}${st.prevR}${st.prevJ},${pp}`;
  }

  visited.add(keyOf(startNode.state));

  let bestEver = startNode;
  let bestScore = scoreFn(startNode.state);

  for (let step = 0; step < maxSteps; step++) {
    const next = [];
    for (let i = 0; i < frontier.length; i++) {
      const node = frontier[i];
      for (let a = 0; a < ACTIONS.length; a++) {
        const act = ACTIONS[a];
        const st = world.stepState(node.state, act);
        if (!st || st.dead) continue;
        if (st.finished) {
          return { node: { state: st, parent: node, act }, reached: true, finished: true };
        }
        if (!keepRegion(st)) continue;
        const k = keyOf(st);
        if (visited.has(k)) continue;
        visited.add(k);
        const child = { state: st, parent: node, act };
        const sc = scoreFn(st);
        if (sc < bestScore) {
          bestScore = sc;
          bestEver = child;
        }
        if (acceptFn(st)) {
          return { node: child, reached: true, finished: false };
        }
        next.push({ child, sc });
      }
    }
    if (next.length === 0) break;
    next.sort((a, b) => a.sc - b.sc);
    frontier = next.slice(0, beamWidth).map((item) => item.child);
  }

  return { node: bestEver, reached: false, finished: false };
}

function reconstructActions(node) {
  const acts = [];
  let cur = node;
  while (cur && cur.parent) {
    acts.push(cur.act);
    cur = cur.parent;
  }
  acts.reverse();
  return acts;
}

function tileCenter(col, row) {
  return { x: col * 32 + 16, y: row * 32 + 16 };
}

function hashTrace(statePayload, actions) {
  const canonical = JSON.stringify({
    actions,
    final_state: statePayload,
  });
  return "sha256:" + crypto.createHash("sha256").update(canonical).digest("hex");
}

function doubleRunVerify(actions, seed = 42, upstreamPath = DEFAULT_UPSTREAM_PATH) {
  const a1 = new AiwanaAdapter({ seed, upstreamPath });
  for (const act of actions) {
    const st = a1.step(act);
    if (st.finished) break;
  }
  const s1 = a1.getState();
  const h1 = hashTrace(s1, actions);

  const a2 = new AiwanaAdapter({ seed, upstreamPath });
  for (const act of actions) {
    const st = a2.step(act);
    if (st.finished) break;
  }
  const s2 = a2.getState();
  const h2 = hashTrace(s2, actions);

  if (h1 !== h2) {
    throw new Error(`Determinism check failed: ${h1} !== ${h2}`);
  }
  return { state: s1, determinism_hash: h1, verified_double_run: true };
}

function solveLevel1(world) {
  const waypoints = [
    // Top row: p(2,4) -> right over spikes to col 23
    { name: "top_edge", target: tileCenter(6, 4), radius: 22, maxSteps: 120 },
    { name: "top_plat1", target: tileCenter(10, 3), radius: 22, maxSteps: 120 },
    { name: "top_mid", target: tileCenter(13, 3), radius: 20, maxSteps: 120 },
    { name: "top_right_pre", target: tileCenter(16, 3), radius: 20, maxSteps: 120 },
    { name: "top_right_wall", target: tileCenter(18, 1), radius: 26, maxSteps: 160, trackPlat: 0 },
    { name: "top_right_over", target: tileCenter(23, 2), radius: 28, maxSteps: 280, trackPlat: 0, beamWidth: 700 },
    // Drop down right shaft col 23 -> left across row 5-7 to col 14 -> drop down col 14 to row 13
    { name: "drop_r4", target: tileCenter(23, 5), radius: 24, maxSteps: 120 },
    { name: "drop_r6", target: tileCenter(19, 6), radius: 22, maxSteps: 160 },
    { name: "cross_to_col17", target: tileCenter(17, 7), radius: 20, maxSteps: 140 },
    { name: "cross_to_col14", target: tileCenter(14, 7), radius: 28, maxSteps: 180 },
    { name: "drop_col14_mid", target: tileCenter(14, 10), radius: 20, maxSteps: 180 },
    { name: "drop_col14_low", target: tileCenter(14, 13), radius: 22, maxSteps: 180 },
    // Row 13-14 over spikes using moving platform #1 -> drop at col 22
    { name: "plat2_wait", target: tileCenter(14, 13), radius: 22, maxSteps: 220, trackPlat: 1, acceptFn: (st) => st.x >= 445 && st.x <= 475 && st.y >= 425 && Math.abs(world.platStates[st.tick][1].x - 480) <= 64 && world.platStates[st.tick][1].hsp > 0 },
    { name: "plat2_right", target: tileCenter(22, 13), radius: 32, maxSteps: 320, trackPlat: 1, beamWidth: 1200 },
    { name: "drop_bottom_right", target: tileCenter(22, 17), radius: 24, maxSteps: 160 },
    // Bottom corridor going left past spikes -> col 10
    { name: "bot_mid_r", target: tileCenter(17, 17), radius: 22, maxSteps: 140 },
    { name: "bot_mid_l", target: tileCenter(14, 17), radius: 22, maxSteps: 140 },
    { name: "shaft_entry", target: tileCenter(10, 17), radius: 20, maxSteps: 140 },
    // Climb up center shaft (cols 9-11) from row 17 to row 6
    { name: "climb_r15", target: tileCenter(9, 14), radius: 18, maxSteps: 160 },
    { name: "climb_r12", target: tileCenter(11, 11), radius: 18, maxSteps: 180 },
    { name: "climb_r9", target: tileCenter(9, 8), radius: 18, maxSteps: 180 },
    { name: "climb_r6", target: tileCenter(10, 6), radius: 18, maxSteps: 180 },
    // Exit shaft left under col 8 -> row 6
    { name: "exit_shaft_l", target: tileCenter(7, 6), radius: 18, maxSteps: 160 },
    // Left side descent to warp (1, 17)
    { name: "left_r9", target: tileCenter(4, 9), radius: 22, maxSteps: 160 },
    { name: "left_gap_r11", target: tileCenter(4, 12), radius: 20, maxSteps: 160 },
    { name: "left_r12", target: tileCenter(1, 13), radius: 22, maxSteps: 160 },
    { name: "warp_clear", target: tileCenter(1, 17), radius: 24, maxSteps: 220, acceptFn: (st) => st.finished === 1 },
  ];

  let curNode = { state: world.initialState(), parent: null, act: null };
  for (const wp of waypoints) {
    const res = searchSegment(world, curNode, wp.target, wp);
    const st = res.node.state;
    console.error(
      `[wp:${wp.name}] reached=${res.reached} finished=${res.finished} tick=${st.tick} pos=(${st.x.toFixed(1)}, ${st.y.toFixed(1)})`
    );
    curNode = res.node;
    if (res.finished) {
      return { finished: true, node: curNode };
    }
    if (!res.reached) {
      return { finished: false, failedAt: wp.name, node: curNode };
    }
  }
  return { finished: Boolean(curNode.state.finished), node: curNode };
}

function main() {
  const levelData = parseLevel1(DEFAULT_UPSTREAM_PATH);
  const world = makeFastWorld(levelData);

  const sol = solveLevel1(world);
  const actions = reconstructActions(sol.node);

  if (!sol.finished) {
    console.log(
      JSON.stringify(
        {
          cleared: false,
          failed_at: sol.failedAt,
          ticks: actions.length,
          fast_state: sol.node.state,
        },
        null,
        2
      )
    );
    process.exit(1);
  }

  // Double-run SHA-256 verification on unmodified upstream node:vm adapter.
  const { state, determinism_hash, verified_double_run } = doubleRunVerify(actions, 42);

  if (!state.finished || state.deaths !== 0) {
    console.log(
      JSON.stringify(
        {
          cleared: false,
          mismatch: true,
          ticks: state.tick,
          deaths: state.deaths,
          finished: state.finished,
          player: state.player,
        },
        null,
        2
      )
    );
    process.exit(2);
  }

  const record = {
    schema_version: "1.0",
    game_id: "ext_iwanna_aiwana",
    commit_sha: UPSTREAM_COMMIT_SHA,
    level_id: "level-1",
    rng_seed: 42,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: 10000,
    frames_or_moves: state.tick,
    metric_label: "progress_score",
    higher_is_better: true,
    determinism_hash,
    agent_id: "waypoint_beam_search_clear",
    verified_at: new Date().toISOString(),
    verified_double_run,
    notes:
      "Unmodified omicronrex/aiwana.html executed headlessly in Node.js node:vm at fixed 50 Hz. Deterministic waypoint-guided beam search achieved a 0-death warp clear of level 1 with double-run SHA-256 verification.",
    extra: {
      upstream_repo: "omicronrex/aiwana.html",
      upstream_license: "Renex Engine License (custom permissive-with-conditions, copyright 2021 renex)",
      cleared: state.finished,
      deaths: state.deaths,
      final_player: state.player,
      warp: state.warp,
    },
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(record, null, 2) + "\n", "utf8");

  console.log(
    JSON.stringify(
      {
        path: OUT_PATH,
        cleared: state.finished,
        ticks: state.tick,
        seconds: Number((state.tick / TICK_RATE_HZ).toFixed(2)),
        deaths: state.deaths,
        final_score: record.final_score,
        player_xy: [state.player?.x, state.player?.y],
        warp_xy: [state.warp?.x, state.warp?.y],
        determinism_hash,
        verified_double_run,
      },
      null,
      2
    )
  );
}

main();
