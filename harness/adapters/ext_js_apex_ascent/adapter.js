"use strict";
/*
 * Headless deterministic TRUE-TAS adapter for zynthlabsio/apex-ascent
 * Commit SHA: 01b2662f0dc8c484d994e174fb2824b80169e01b (MIT)
 * Executes upstream physics.js + levels.js directly at game fixed timestep STEP = 1/120 s.
 * 0 RNG calls, 0 clock calls.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_SRC_DIR = process.env.APEX_ASCENT_SRC || "/tmp/open-tas-ext-batch22/apex-ascent";
const Physics = require(path.join(DEFAULT_SRC_DIR, "physics.js"));
const { LEVELS } = require(path.join(DEFAULT_SRC_DIR, "levels.js"));

const { C, makeWorld, newPlayer, step, findMarker, portalRect, rectsOverlap } = Physics;
const TILE = C.TILE;
const TICK_HZ = 120;
const DT = 1 / TICK_HZ;
const COMMIT_SHA = "01b2662f0dc8c484d994e174fb2824b80169e01b";
const GAME_ID = "ext_js_apex_ascent";

// Action encoding (4-bit integer bitmask 0..15):
// bit 0 (1): left
// bit 1 (2): right
// bit 2 (4): jumpHeld
// bit 3 (8): jumpPressed (edge trigger)
const ACT_LEFT = 1;
const ACT_RIGHT = 2;
const ACT_JUMP_HELD = 4;
const ACT_JUMP_PRESSED = 8;

function encodeAction(left, right, jumpHeld, jumpPressed) {
  return (left ? ACT_LEFT : 0)
    | (right ? ACT_RIGHT : 0)
    | (jumpHeld ? ACT_JUMP_HELD : 0)
    | (jumpPressed ? ACT_JUMP_PRESSED : 0);
}

function decodeAction(mask) {
  return {
    left: (mask & ACT_LEFT) !== 0,
    right: (mask & ACT_RIGHT) !== 0,
    jumpHeld: (mask & ACT_JUMP_HELD) !== 0,
    jumpPressed: (mask & ACT_JUMP_PRESSED) !== 0,
  };
}

function initStage(levelIdx) {
  if (levelIdx < 0 || levelIdx >= LEVELS.length) {
    throw new Error(`Invalid levelIdx: ${levelIdx}`);
  }
  const L = LEVELS[levelIdx];
  const world = makeWorld(L.grid);
  const sp = findMarker(world, "P");
  const spawn = {
    x: sp.tx * TILE + (TILE - C.PLAYER_W) / 2,
    y: (sp.ty + 1) * TILE - C.PLAYER_H,
  };
  const portal = portalRect(world);
  const player = newPlayer(spawn.x, spawn.y);
  player.onGround = true;
  return {
    levelIdx,
    name: L.name,
    par: L.par,
    world,
    spawn,
    portal,
    player,
    ticks: 0,
    deaths: 0,
    cleared: false,
  };
}

function clonePlayer(p) {
  return {
    x: p.x, y: p.y, vx: p.vx, vy: p.vy,
    onGround: p.onGround, wallDir: p.wallDir,
    coyote: p.coyote, buffer: p.buffer, facing: p.facing,
    jumpActive: p.jumpActive, dead: p.dead, fellOut: p.fellOut,
  };
}

function stepStage(st, mask) {
  if (st.cleared) return [];
  const input = decodeAction(mask);
  const ev = step(st.world, st.player, input, DT);
  st.ticks++;
  if (ev.includes("die")) {
    st.deaths++;
    st.player = newPlayer(st.spawn.x, st.spawn.y);
    st.player.onGround = true;
    return ev;
  }
  const p = st.player;
  const pr = { x: p.x, y: p.y, w: C.PLAYER_W, h: C.PLAYER_H };
  if (st.portal && rectsOverlap(pr, st.portal)) {
    st.cleared = true;
    ev.push("clear");
  }
  return ev;
}

function digestState(stagesSummary) {
  const h = crypto.createHash("sha256");
  h.update(JSON.stringify(stagesSummary));
  return "sha256:" + h.digest("hex");
}

function replayStage(levelIdx, actions) {
  const st = initStage(levelIdx);
  const traceHash = crypto.createHash("sha256");
  for (let i = 0; i < actions.length; i++) {
    const mask = actions[i];
    const ev = stepStage(st, mask);
    // Hash compact per-tick snapshot for strict determinism verification
    traceHash.update(`${mask}:${st.player.x.toFixed(4)},${st.player.y.toFixed(4)},${st.player.vx.toFixed(2)},${st.player.vy.toFixed(2)},${st.deaths},${st.cleared ? 1 : 0};`);
    if (st.cleared) break;
  }
  return {
    level_idx: levelIdx,
    name: st.name,
    par_s: st.par,
    ticks: st.ticks,
    seconds: Number((st.ticks / TICK_HZ).toFixed(4)),
    deaths: st.deaths,
    cleared: st.cleared,
    final_x: Number(st.player.x.toFixed(4)),
    final_y: Number(st.player.y.toFixed(4)),
    actions_used: st.ticks,
    trace_sha256: "sha256:" + traceHash.digest("hex"),
  };
}

function replayAllStages(stageActionsList) {
  const perStage = [];
  let totalTicks = 0;
  let totalDeaths = 0;
  let clearedCount = 0;
  const combinedTrace = crypto.createHash("sha256");
  for (let i = 0; i < stageActionsList.length; i++) {
    const res = replayStage(i, stageActionsList[i]);
    perStage.push(res);
    totalTicks += res.ticks;
    totalDeaths += res.deaths;
    if (res.cleared) clearedCount++;
    combinedTrace.update(`${i}:${res.trace_sha256}|`);
  }
  const determinismHash = "sha256:" + combinedTrace.digest("hex");
  const flatActionsHash = crypto.createHash("sha256")
    .update(JSON.stringify(stageActionsList))
    .digest("hex");
  return {
    cleared_count: clearedCount,
    total_stages: stageActionsList.length,
    total_ticks: totalTicks,
    total_seconds: Number((totalTicks / TICK_HZ).toFixed(4)),
    total_deaths: totalDeaths,
    per_stage: perStage,
    determinism_hash: determinismHash,
    actions_sha256: "sha256:" + flatActionsHash,
  };
}

function extractStageActionsFromReplay(data) {
  if (data.extra && Array.isArray(data.extra.stage_actions)) {
    return data.extra.stage_actions;
  }
  if (data.extra && Array.isArray(data.extra.stage_boundaries) && Array.isArray(data.actions)) {
    const out = [];
    let offset = 0;
    for (const len of data.extra.stage_boundaries) {
      out.push(data.actions.slice(offset, offset + len));
      offset += len;
    }
    return out;
  }
  throw new Error("Replay JSON missing stage_actions or stage_boundaries");
}

function verifyReplayFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const data = JSON.parse(raw);
  const stageActions = extractStageActionsFromReplay(data);
  const r1 = replayAllStages(stageActions);
  const r2 = replayAllStages(stageActions);
  const match = r1.determinism_hash === r2.determinism_hash
    && r1.total_ticks === r2.total_ticks
    && r1.total_deaths === r2.total_deaths
    && r1.cleared_count === r2.cleared_count;
  const matchesFile = data.determinism_hash === r1.determinism_hash
    && data.frames_or_moves === r1.total_ticks;
  return { match, matchesFile, r1, r2 };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--verify");
  if (idx !== -1 && args[idx + 1]) {
    const fp = args[idx + 1];
    const v = verifyReplayFile(fp);
    console.log(JSON.stringify({
      file: fp,
      double_run_match: v.match,
      matches_recorded_hash: v.matchesFile,
      cleared: `${v.r1.cleared_count}/${v.r1.total_stages}`,
      total_ticks: v.r1.total_ticks,
      total_seconds: v.r1.total_seconds,
      total_deaths: v.r1.total_deaths,
      determinism_hash: v.r1.determinism_hash,
      actions_sha256: v.r1.actions_sha256,
    }, null, 2));
    if (!v.match || !v.matchesFile) process.exit(1);
  } else {
    console.log("Usage: node adapter.js --verify <replay.json>");
  }
}

module.exports = {
  Physics,
  LEVELS,
  C,
  TILE,
  TICK_HZ,
  DT,
  COMMIT_SHA,
  GAME_ID,
  ACT_LEFT,
  ACT_RIGHT,
  ACT_JUMP_HELD,
  ACT_JUMP_PRESSED,
  encodeAction,
  decodeAction,
  initStage,
  clonePlayer,
  stepStage,
  replayStage,
  replayAllStages,
  verifyReplayFile,
  digestState,
};
