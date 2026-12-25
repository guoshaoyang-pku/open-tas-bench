/**
 * ext_iwanna_deep: Harder-room & unassisted-search probe for omicronrex/aiwana.html.
 *
 * Read-only upstream inspection finding:
 *   Unmodified omicronrex/aiwana.html (commit 50de84f318a2b137cb4b4c75445b36d9fa49cb68)
 *   contains ONLY 2 entries in `levels[]`:
 *     - levels[0]: title screen (walls only, no player, no warp)
 *     - levels[1]: single 800x608 (25x19 tile) multi-hazard room with warp at tile (1, 17)
 *   Hitting the warp executes:
 *     if (level == levels.length - 1) { finished = 1; } else { loadLevel(++level); }
 *   There is NO level 2 or subsequent room in upstream aiwana.html.
 *
 * Because upstream has no level-2 room, this probe evaluates lightweight & unassisted
 * agents (zero hand-coded room waypoints) across the 7 logical hazard sectors inside the
 * full level-1 gauntlet, strictly honoring a 50,000 simulated-tick search budget and
 * recording honest solved:false / death / max-(x,y) / sector outcomes.
 *
 * Strict isolation:
 *   - Reads ../ext_iwanna/aiwana_adapter.mjs and /tmp/open-tas-iwanna-ext/aiwana.html/aiwana.html read-only.
 *   - Writes ONLY harness/adapters/ext_iwanna_deep/{summary.json} and
 *     submissions/runs/ext_iwanna_deep_*.json.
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
} from "../ext_iwanna/aiwana_adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const RUNS_DIR = path.join(REPO_ROOT, "submissions/runs");
const SUMMARY_PATH = path.join(__dirname, "summary.json");

const SEARCH_BUDGET_TICKS = 50_000;
const ACTIONS = ["R", "RJ", "L", "LJ", "", "J"];

// Logical sequential sectors within the single upstream playable room (levels[1]).
// Tile grid is 25x19 (32px tiles, 800x608 canvas).
function classifySector(x, y, finished) {
  if (finished) return "S8_warp_clear";
  const col = Math.floor((x + 5.5) / 32);
  const row = Math.floor((y + 10.5) / 32);
  if (row <= 4 && col <= 17) return "S1_top_corridor";
  if (row <= 4 && col >= 18) return "S2_top_right_plat1";
  if (row >= 5 && row <= 12 && col >= 14) return "S3_right_zigzag_shaft";
  if (row >= 13 && row <= 15 && col >= 13) return "S4_mid_pit_plat2";
  if (row >= 16 && col >= 9) return "S5_bottom_corridor";
  if (row >= 5 && row <= 15 && col >= 8 && col <= 12) return "S6_center_climb_shaft";
  if (col <= 7 && row >= 6) return "S7_left_descent";
  return "S1_top_corridor";
}

const SECTOR_ORDER = [
  "S1_top_corridor",
  "S2_top_right_plat1",
  "S3_right_zigzag_shaft",
  "S4_mid_pit_plat2",
  "S5_bottom_corridor",
  "S6_center_climb_shaft",
  "S7_left_descent",
  "S8_warp_clear",
];

function sectorRank(name) {
  return SECTOR_ORDER.indexOf(name);
}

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

function inspectUpstreamLevels(upstreamPath = DEFAULT_UPSTREAM_PATH) {
  const html = fs.readFileSync(upstreamPath, "utf8");
  const m = html.match(/levels=\[[\s\S]*?\];/);
  if (!m) throw new Error("Could not parse levels array from aiwana.html");
  // eslint-disable-next-line no-eval
  const levels = eval(m[0].replace(/^levels=/, ""));

  const summaries = levels.map((data, idx) => {
    const hasPlayer = data.includes("p");
    const hasWarp = data.includes("w");
    const spikes = [...data].filter((c) => "^v<>".includes(c)).length;
    const platforms = [...data].filter((c) => c === "~").length;
    const saves = [...data].filter((c) => c === "s").length;
    return {
      level_index: idx,
      length: data.length,
      playable: hasPlayer && hasWarp,
      has_player: hasPlayer,
      has_warp: hasWarp,
      spike_tiles: spikes,
      platform_tiles: platforms,
      save_tiles: saves,
    };
  });

  // Parse level 1 geometry for the fast physics mirror used by bounded blind search.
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
  // Upstream loadLevel(1): if (number==1) spikes.push(new SpikeDown(352,176));
  spikes.push({ type: "v", x: 352, y: 176, width: 32, height: 32 });

  return {
    levels_count: levels.length,
    playable_levels: summaries.filter((s) => s.playable).map((s) => s.level_index),
    level_2_exists: levels.length > 2,
    levels: summaries,
    level1: { walls, spikes, platforms, warp, spawn },
  };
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

  const MAX_TICKS = 3000;
  const platStates = [];
  const curPlats = initPlats.map((p) => ({ x: p.x, y: p.y, width: 32, height: 8, hsp: p.hsp }));
  for (let t = 0; t <= MAX_TICKS; t++) {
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
    x += h * 3;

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

  return { initialState, stepState, platStates, warp, spawn };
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

function hashTrace(statePayload, actions) {
  const canonical = JSON.stringify({
    actions,
    final_state: statePayload,
  });
  return "sha256:" + crypto.createHash("sha256").update(canonical).digest("hex");
}

function executeAndCollectStats(actions, seed = 42, upstreamPath = DEFAULT_UPSTREAM_PATH) {
  const a = new AiwanaAdapter({ seed, upstreamPath });
  const init = a.getState();
  const wx = (init.warp?.x ?? 32) + 16;
  const wy = (init.warp?.y ?? 544) + 16;

  let maxX = init.player?.x ?? 0;
  let maxY = init.player?.y ?? 0;
  let minDistToWarp = Math.hypot((init.player?.x ?? 0) + 5.5 - wx, (init.player?.y ?? 0) + 10.5 - wy);
  const sectorsSet = new Set([classifySector(init.player?.x ?? 0, init.player?.y ?? 0, init.finished)]);
  let furthestSector = classifySector(init.player?.x ?? 0, init.player?.y ?? 0, init.finished);

  for (const act of actions) {
    const st = a.step(act);
    if (st.player) {
      if (st.player.x > maxX) maxX = st.player.x;
      if (st.player.y > maxY) maxY = st.player.y;
      const d = Math.hypot(st.player.x + 5.5 - wx, st.player.y + 10.5 - wy);
      if (d < minDistToWarp) minDistToWarp = d;
      const sec = classifySector(st.player.x, st.player.y, st.finished);
      sectorsSet.add(sec);
      if (sectorRank(sec) > sectorRank(furthestSector)) {
        furthestSector = sec;
      }
    }
    if (st.finished) break;
  }

  const finalState = a.getState();
  const hash = hashTrace(finalState, actions);
  const roomsReached = SECTOR_ORDER.filter((s) => sectorsSet.has(s));

  return {
    state: finalState,
    hash,
    metrics: {
      max_x: Number(maxX.toFixed(2)),
      max_y: Number(maxY.toFixed(2)),
      min_dist_to_warp: Number(minDistToWarp.toFixed(2)),
      furthest_sector: furthestSector,
      rooms_reached: roomsReached,
      sectors_count: roomsReached.length,
    },
  };
}

function doubleRunVerify(actions, seed = 42, upstreamPath = DEFAULT_UPSTREAM_PATH) {
  const r1 = executeAndCollectStats(actions, seed, upstreamPath);
  const r2 = executeAndCollectStats(actions, seed, upstreamPath);
  if (r1.hash !== r2.hash) {
    throw new Error(`Determinism check failed: ${r1.hash} !== ${r2.hash}`);
  }
  return {
    state: r1.state,
    metrics: r1.metrics,
    determinism_hash: r1.hash,
    verified_double_run: true,
  };
}

function buildReplayRecord({ agentId, levelId, actions, verification, notes, extra }) {
  const { state, metrics, determinism_hash, verified_double_run } = verification;
  const solved = Boolean(state.finished);
  // Progress score: 10000 on clear, else max sector index * 100 + max rightward progress - 100 * deaths.
  const sectorBonus = sectorRank(metrics.furthest_sector) * 100;
  const dx = Math.max(0, Math.round(metrics.max_x - 80));
  const finalScore = solved ? 10000 : sectorBonus + dx - state.deaths * 100;

  return {
    schema_version: "1.0",
    game_id: "ext_iwanna_deep",
    commit_sha: UPSTREAM_COMMIT_SHA,
    level_id: levelId,
    rng_seed: 42,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: finalScore,
    frames_or_moves: state.tick,
    metric_label: "progress_score",
    higher_is_better: true,
    determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run,
    notes,
    extra: {
      upstream_repo: "omicronrex/aiwana.html",
      upstream_license: "Renex Engine License (custom permissive-with-conditions, copyright 2021 renex)",
      level_2_exists: false,
      solved,
      cleared: solved,
      deaths: state.deaths,
      max_x: metrics.max_x,
      max_y: metrics.max_y,
      min_dist_to_warp: metrics.min_dist_to_warp,
      furthest_sector: metrics.furthest_sector,
      rooms_reached: metrics.rooms_reached,
      sectors_count: metrics.sectors_count,
      final_player: state.player,
      warp: state.warp,
      ...extra,
    },
  };
}

function runBaselineNoop() {
  const actions = Array.from({ length: 300 }, () => "");
  const verification = doubleRunVerify(actions, 42);
  return buildReplayRecord({
    agentId: "baseline_noop",
    levelId: "level-1-full-gauntlet",
    actions,
    verification,
    notes:
      "Unmodified omicronrex/aiwana.html (no level-2 exists upstream). Idle noop baseline for 300 ticks (6.0s at 50 Hz) records honest solved:false.",
    extra: {
      search_budget_ticks: 0,
      search_ticks_used: 0,
    },
  });
}

function runReactiveJump() {
  // Lightweight reactive rightward jumper with no map knowledge and no waypoints.
  // If dead, waits 20 ticks (for upstream blood particles) and issues RESET ("r") to retry.
  const actions = [];
  const a = new AiwanaAdapter({ seed: 42 });
  const maxTicks = 800;
  let deadTimer = 0;

  for (let t = 0; t < maxTicks; t++) {
    const st = a.getState();
    if (st.finished) break;

    let act = "R";
    if (st.player?.dead) {
      deadTimer += 1;
      if (deadTimer >= 20) {
        act = "RESET";
        deadTimer = 0;
      } else {
        act = "";
      }
    } else if (st.player) {
      deadTimer = 0;
      // Blind periodic jump / double-jump rhythm without inspecting walls or spikes.
      const phase = t % 28;
      if (phase === 4 || phase === 5 || phase === 16 || phase === 17) {
        act = st.player.uplk ? "R" : "RJ";
      } else if (st.player.vsp < 0) {
        act = "RJ";
      }
    }
    actions.push(act);
    a.step(act);
  }

  const verification = doubleRunVerify(actions, 42);
  return buildReplayRecord({
    agentId: "reactive_jump",
    levelId: "level-1-full-gauntlet",
    actions,
    verification,
    notes:
      "Unmodified omicronrex/aiwana.html (no level-2 exists upstream). Blind reactive rightward jumper (no waypoints, resets 20 ticks after death) over 800 ticks at 50 Hz.",
    extra: {
      search_budget_ticks: 0,
      search_ticks_used: 0,
    },
  });
}

function runBoundedBeam(world, mode) {
  // Strictly bounded unassisted beam search (NO hand-coded waypoints).
  // Budget counts every stepState() expansion across the entire run.
  const warpX = world.warp.x + 16;
  const warpY = world.warp.y + 16;
  const beamWidth = mode === "warp_dist" ? 120 : 120;
  const maxDepth = 900;

  let ticksUsed = 0;
  let budgetExhausted = false;
  let deadExpansions = 0;

  const visited = new Set();
  const seenTiles = new Set();

  function stateKey(st) {
    const qx = Math.round(st.x / 3);
    const qy = Math.round(st.y / 3);
    const qv = Math.round(st.vsp * 2);
    return `${qx},${qy},${qv},${st.jump},${st.djump},${st.uplk},${st.onplatform},${st.prevL}${st.prevR}${st.prevJ}`;
  }

  function tileKey(st) {
    return `${Math.floor((st.x + 5.5) / 16)},${Math.floor((st.y + 10.5) / 16)}`;
  }

  function scoreState(st, isNewTile) {
    if (st.finished) return -1e9;
    const dist = Math.hypot(st.x + 5.5 - warpX, st.y + 10.5 - warpY);
    if (mode === "warp_dist") {
      // Greedy unassisted heuristic: Euclidean distance to warp (no map walls or waypoints).
      return dist - st.djump * 1.5;
    }
    // Novelty-guided unassisted heuristic: reward visiting deeper sectors / new tiles / rightward+downward progress.
    const sec = sectorRank(classifySector(st.x, st.y, st.finished));
    return -sec * 250 - st.x * 0.45 - st.y * 0.65 - (isNewTile ? 180 : 0) - st.djump * 2;
  }

  const startState = world.initialState();
  const startNode = { state: startState, parent: null, act: null };
  let frontier = [startNode];
  visited.add(stateKey(startState));
  seenTiles.add(tileKey(startState));

  let bestNode = startNode;
  let bestScore = scoreState(startState, true);
  let solvedNode = null;

  for (let depth = 0; depth < maxDepth; depth++) {
    const next = [];
    for (let i = 0; i < frontier.length; i++) {
      const node = frontier[i];
      for (let a = 0; a < ACTIONS.length; a++) {
        if (ticksUsed >= SEARCH_BUDGET_TICKS) {
          budgetExhausted = true;
          break;
        }
        const act = ACTIONS[a];
        ticksUsed += 1;
        const st = world.stepState(node.state, act);
        if (!st) continue;
        if (st.dead) {
          deadExpansions += 1;
          continue;
        }
        if (st.finished) {
          solvedNode = { state: st, parent: node, act };
          break;
        }
        const k = stateKey(st);
        if (visited.has(k)) continue;
        visited.add(k);
        const tk = tileKey(st);
        const isNewTile = !seenTiles.has(tk);
        if (isNewTile) seenTiles.add(tk);

        const child = { state: st, parent: node, act };
        const sc = scoreState(st, isNewTile);
        if (sc < bestScore) {
          bestScore = sc;
          bestNode = child;
        }
        next.push({ child, sc });
      }
      if (solvedNode || budgetExhausted) break;
    }
    if (solvedNode || budgetExhausted || next.length === 0) break;
    next.sort((a, b) => a.sc - b.sc);
    frontier = next.slice(0, beamWidth).map((item) => item.child);
  }

  const chosen = solvedNode || bestNode;
  const actions = reconstructActions(chosen);
  const verification = doubleRunVerify(actions, 42);

  const agentId = mode === "warp_dist" ? "beam_blind_warp_50k" : "beam_novelty_50k";
  const notes =
    mode === "warp_dist"
      ? `Unassisted bounded beam search (NO hand-coded waypoints, Euclidean distance to warp heuristic, strict ${SEARCH_BUDGET_TICKS}-tick search budget).`
      : `Unassisted bounded beam search (NO hand-coded waypoints, sector/tile novelty + x,y progress heuristic, strict ${SEARCH_BUDGET_TICKS}-tick search budget).`;

  return buildReplayRecord({
    agentId,
    levelId: "level-1-full-gauntlet",
    actions,
    verification,
    notes,
    extra: {
      search_budget_ticks: SEARCH_BUDGET_TICKS,
      search_ticks_used: ticksUsed,
      budget_exhausted: budgetExhausted,
      dead_expansions_pruned: deadExpansions,
      unique_states_visited: visited.size,
      unique_16px_tiles_visited: seenTiles.size,
      beam_width: beamWidth,
    },
  });
}

function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const inspection = inspectUpstreamLevels(DEFAULT_UPSTREAM_PATH);
  const world = makeFastWorld(inspection.level1);

  const probes = [
    { file: "ext_iwanna_deep_baseline_noop.json", record: runBaselineNoop() },
    { file: "ext_iwanna_deep_reactive_jump.json", record: runReactiveJump() },
    { file: "ext_iwanna_deep_beam_blind_50k.json", record: runBoundedBeam(world, "warp_dist") },
    { file: "ext_iwanna_deep_beam_novelty_50k.json", record: runBoundedBeam(world, "novelty") },
  ];

  const probeSummaries = [];
  for (const p of probes) {
    const outPath = path.join(RUNS_DIR, p.file);
    fs.writeFileSync(outPath, JSON.stringify(p.record, null, 2) + "\n", "utf8");
    probeSummaries.push({
      replay_file: `submissions/runs/${p.file}`,
      agent_id: p.record.agent_id,
      level_id: p.record.level_id,
      solved: p.record.extra.solved,
      final_score: p.record.final_score,
      ticks: p.record.frames_or_moves,
      deaths: p.record.extra.deaths,
      max_x: p.record.extra.max_x,
      max_y: p.record.extra.max_y,
      min_dist_to_warp: p.record.extra.min_dist_to_warp,
      furthest_sector: p.record.extra.furthest_sector,
      rooms_reached: p.record.extra.rooms_reached,
      search_budget_ticks: p.record.extra.search_budget_ticks,
      search_ticks_used: p.record.extra.search_ticks_used,
      budget_exhausted: p.record.extra.budget_exhausted ?? false,
      dead_expansions_pruned: p.record.extra.dead_expansions_pruned ?? 0,
      determinism_hash: p.record.determinism_hash,
      verified_double_run: p.record.verified_double_run,
    });
  }

  const summary = {
    suite_id: "ext_iwanna_deep",
    upstream_repo: "omicronrex/aiwana.html",
    upstream_commit_sha: UPSTREAM_COMMIT_SHA,
    upstream_path: DEFAULT_UPSTREAM_PATH,
    tick_rate_hz: TICK_RATE_HZ,
    search_budget_ticks: SEARCH_BUDGET_TICKS,
    verified_at: new Date().toISOString(),
    upstream_level_inventory: {
      levels_count: inspection.levels_count,
      playable_levels: inspection.playable_levels,
      level_2_exists: inspection.level_2_exists,
      finding:
        "Upstream aiwana.html contains only levels[0] (title screen) and levels[1] (single 800x608 25x19 tile room with warp at tile (1,17)). Reaching the warp sets finished=1. There is no level-2+ room upstream.",
      levels: inspection.levels,
    },
    sector_order: SECTOR_ORDER,
    probes: probeSummaries,
  };

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

main();
