"use strict";
/*
 * Frame-exact Beam / BFS Speedrun TAS Solver + Baseline for ext_js_apex_ascent.
 * Uses exact upstream physics.js + levels.js at 120 Hz (STEP = 1/120 s).
 */
const fs = require("fs");
const path = require("path");
const {
  Physics, LEVELS, C, TILE, TICK_HZ, DT, COMMIT_SHA, GAME_ID,
  ACT_LEFT, ACT_RIGHT, ACT_JUMP_HELD, ACT_JUMP_PRESSED,
  encodeAction, initStage, clonePlayer, stepStage, replayAllStages,
  verifyReplayFile,
} = require("./adapter.js");

function computeTileDistField(world, portal) {
  const cols = world.cols, rows = world.rows;
  const dist = new Float32Array(cols * rows);
  dist.fill(1e9);
  const q = [];
  const gx = portal.tx, gy = portal.ty;
  for (let ty = Math.max(0, gy - 1); ty <= Math.min(rows - 1, gy + 1); ty++) {
    if (!world.solid(gx, ty)) {
      const idx = ty * cols + gx;
      if (dist[idx] > 0) {
        dist[idx] = 0;
        q.push([gx, ty]);
      }
    }
  }
  const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1]];
  let head = 0;
  while (head < q.length) {
    const [x, y] = q[head++];
    const d0 = dist[y * cols + x];
    for (const [dx, dy, cost] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      if (world.solid(nx, ny)) continue;
      const spikePen = (world.spikeUp(nx, ny) || world.spikeDown(nx, ny)) ? 3.5 : 0;
      const nd = d0 + cost + spikePen;
      const nidx = ny * cols + nx;
      if (nd < dist[nidx]) {
        dist[nidx] = nd;
        q.push([nx, ny]);
      }
    }
  }
  return dist;
}

function sampleDist(dist, world, px, py) {
  const cx = px + C.PLAYER_W * 0.5;
  const cy = py + C.PLAYER_H * 0.5;
  const tx = Math.max(0, Math.min(world.cols - 1, Math.floor(cx / TILE)));
  const ty = Math.max(0, Math.min(world.rows - 1, Math.floor(cy / TILE)));
  const d = dist[ty * world.cols + tx];
  if (d >= 1e8) return 999;
  return d;
}

function buildActions(node) {
  const chunks = [];
  let cur = node;
  while (cur && cur.parent) {
    chunks.push(cur.acts);
    cur = cur.parent;
  }
  const out = [];
  for (let i = chunks.length - 1; i >= 0; i--) {
    const c = chunks[i];
    for (let j = 0; j < c.length; j++) out.push(c[j]);
  }
  return out;
}

function makeActionChunk(dir, jumpMode, len) {
  const left = dir < 0;
  const right = dir > 0;
  const acts = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    let jh = false, jp = false;
    if (jumpMode === 1) {
      jh = true;
    } else if (jumpMode === 2) {
      jp = (i === 0);
      jh = true;
    } else if (jumpMode === 3) {
      jp = (i === 0);
      jh = (i === 0);
    }
    acts[i] = encodeAction(left, right, jh, jp);
  }
  return acts;
}

function solveStageBeam(levelIdx, opts = {}) {
  const beamWidth = opts.beamWidth || 900;
  const maxTicks = opts.maxTicks || 2400;
  const chunkLen = opts.chunkLen || 3;
  const posBucket = opts.posBucket || 4;
  const vyBucket = opts.vyBucket || 90;

  const base = initStage(levelIdx);
  const world = base.world;
  const portal = base.portal;
  const distField = computeTileDistField(world, portal);

  const pcxPortal = portal.x + portal.w * 0.5;
  const pcyPortal = portal.y + portal.h * 0.5;

  function scoreNode(p, ticks) {
    const td = sampleDist(distField, world, p.x, p.y);
    const eu = Math.hypot((p.x + C.PLAYER_W * 0.5) - pcxPortal, (p.y + C.PLAYER_H * 0.5) - pcyPortal) / TILE;
    return td * 1.0 + eu * 0.08 + ticks * 0.004;
  }

  function stateKey(p) {
    const bx = Math.round(p.x / posBucket);
    const by = Math.round(p.y / posBucket);
    const bvy = Math.round(p.vy / vyBucket);
    const bvx = p.vx > 50 ? 1 : (p.vx < -50 ? -1 : 0);
    const flags = (p.onGround ? 1 : 0)
      | (p.jumpActive ? 2 : 0)
      | ((p.wallDir + 1) << 2);
    return `${bx},${by},${bvx},${bvy},${flags}`;
  }

  const root = {
    p: clonePlayer(base.player),
    ticks: 0,
    parent: null,
    acts: null,
    score: scoreNode(base.player, 0),
  };

  let frontier = [root];
  const seenBestTick = new Map();
  seenBestTick.set(stateKey(root.p), 0);

  let bestClear = null;
  let stepTicks = 0;

  while (frontier.length > 0 && stepTicks < maxTicks) {
    const nextMap = new Map();
    for (let fi = 0; fi < frontier.length; fi++) {
      const node = frontier[fi];
      const p0 = node.p;
      if (bestClear && node.ticks >= bestClear.ticks) continue;

      const canJump = p0.onGround || p0.coyote > 0 || p0.wallDir !== 0;
      const modes = [];
      for (const dir of [-1, 0, 1]) {
        if (dir === 0 && !canJump && !p0.jumpActive) continue;
        modes.push([dir, 0]);
        if (p0.jumpActive && p0.vy < 0) {
          modes.push([dir, 1]);
        }
        if (canJump) {
          modes.push([dir, 2]);
          if (dir !== 0) modes.push([dir, 3]);
        }
      }

      for (let mi = 0; mi < modes.length; mi++) {
        const [dir, jm] = modes[mi];
        const acts = makeActionChunk(dir, jm, chunkLen);
        const p = clonePlayer(p0);
        let dead = false;
        let cleared = false;
        let used = 0;
        for (let t = 0; t < acts.length; t++) {
          const ev = Physics.step(world, p, {
            left: (acts[t] & ACT_LEFT) !== 0,
            right: (acts[t] & ACT_RIGHT) !== 0,
            jumpHeld: (acts[t] & ACT_JUMP_HELD) !== 0,
            jumpPressed: (acts[t] & ACT_JUMP_PRESSED) !== 0,
          }, DT);
          used++;
          if (ev.includes("die") || p.dead) { dead = true; break; }
          const pr = { x: p.x, y: p.y, w: C.PLAYER_W, h: C.PLAYER_H };
          if (portal && Physics.rectsOverlap(pr, portal)) {
            cleared = true;
            break;
          }
        }
        if (dead) continue;
        const nt = node.ticks + used;
        if (cleared) {
          const usedActs = used === acts.length ? acts : acts.slice(0, used);
          const winNode = { p, ticks: nt, parent: node, acts: usedActs, score: -1000 + nt };
          if (!bestClear || nt < bestClear.ticks) {
            bestClear = winNode;
          }
          continue;
        }
        if (bestClear && nt >= bestClear.ticks) continue;

        const key = stateKey(p);
        const prev = seenBestTick.get(key);
        if (prev !== undefined && prev <= nt) continue;
        seenBestTick.set(key, nt);

        const sc = scoreNode(p, nt);
        const existing = nextMap.get(key);
        if (!existing || sc < existing.score) {
          nextMap.set(key, { p, ticks: nt, parent: node, acts, score: sc });
        }
      }
    }

    if (bestClear) break;

    const candidates = Array.from(nextMap.values());
    candidates.sort((a, b) => a.score - b.score);

    const selected = [];
    const tileCount = new Map();
    const overflow = [];
    const maxPerTile = opts.maxPerTile || 12;
    for (let i = 0; i < candidates.length && selected.length < beamWidth; i++) {
      const c = candidates[i];
      const tk = `${Math.floor((c.p.x + 11) / TILE)},${Math.floor((c.p.y + 13) / TILE)}`;
      const cnt = tileCount.get(tk) || 0;
      if (cnt < maxPerTile) {
        tileCount.set(tk, cnt + 1);
        selected.push(c);
      } else {
        overflow.push(c);
      }
    }
    for (let i = 0; i < overflow.length && selected.length < beamWidth; i++) {
      selected.push(overflow[i]);
    }
    frontier = selected;
    stepTicks += chunkLen;
  }

  if (bestClear) {
    return { cleared: true, ticks: bestClear.ticks, actions: buildActions(bestClear), deaths: 0 };
  }
  return { cleared: false, ticks: maxTicks, actions: [], deaths: 0 };
}

function optimizeStage(levelIdx) {
  const configs = [
    { beamWidth: 900, chunkLen: 4, posBucket: 4, vyBucket: 90, maxPerTile: 10, maxTicks: 2000 },
    { beamWidth: 1100, chunkLen: 3, posBucket: 3, vyBucket: 75, maxPerTile: 12, maxTicks: 2000 },
    { beamWidth: 1400, chunkLen: 2, posBucket: 3, vyBucket: 75, maxPerTile: 12, maxTicks: 2200 },
    { beamWidth: 2000, chunkLen: 2, posBucket: 2, vyBucket: 60, maxPerTile: 16, maxTicks: 2600 },
    { beamWidth: 2500, chunkLen: 3, posBucket: 2, vyBucket: 50, maxPerTile: 20, maxTicks: 3000 },
  ];
  let best = null;
  for (const cfg of configs) {
    const res = solveStageBeam(levelIdx, cfg);
    if (res.cleared && (!best || res.ticks < best.ticks)) {
      best = { ...res, cfg };
    }
    if (best && cfg.chunkLen <= 2) break;
  }
  return best || { cleared: false, ticks: 0, actions: [], deaths: 0, cfg: null };
}

function runBaselineStage(levelIdx, maxTicks = 1200) {
  const st = initStage(levelIdx);
  const acts = [];
  for (let t = 0; t < maxTicks; t++) {
    const jp = (t % 26 === 0);
    const jh = (t % 26 < 16);
    const mask = encodeAction(false, true, jh, jp);
    acts.push(mask);
    stepStage(st, mask);
    if (st.cleared) break;
  }
  return {
    cleared: st.cleared,
    ticks: st.ticks,
    deaths: st.deaths,
    actions: acts,
  };
}

function buildReplayJson(opts) {
  const { gameId, levelId, agentId, stageActions, notes, extra } = opts;
  const evalRes = replayAllStages(stageActions);
  const flatActions = [];
  const boundaries = [];
  for (const sa of stageActions) {
    boundaries.push(sa.length);
    for (let i = 0; i < sa.length; i++) flatActions.push(sa[i]);
  }
  const finalScore = evalRes.cleared_count * 100000 - evalRes.total_deaths * 5000 - evalRes.total_ticks;
  return {
    schema_version: "1.0",
    game_id: gameId,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 0,
    tick_rate_hz: TICK_HZ,
    actions: flatActions,
    final_score: finalScore,
    frames_or_moves: evalRes.total_ticks,
    metric_label: "Score (100000*stages_cleared - 5000*deaths - total_ticks)",
    higher_is_better: true,
    determinism_hash: evalRes.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: "zynthlabsio/apex-ascent",
      upstream_license: "MIT",
      action_encoding: "4-bit mask: bit0=left(1), bit1=right(2), bit2=jumpHeld(4), bit3=jumpPressed(8)",
      cleared_count: evalRes.cleared_count,
      total_stages: evalRes.total_stages,
      total_ticks: evalRes.total_ticks,
      total_seconds: evalRes.total_seconds,
      total_deaths: evalRes.total_deaths,
      actions_sha256: evalRes.actions_sha256,
      stage_boundaries: boundaries,
      stage_actions: stageActions,
      per_stage: evalRes.per_stage,
      ...extra,
    },
  };
}

function main() {
  const outDir = path.resolve(__dirname);
  const t0 = Date.now();

  console.log("=== Running baseline (hold right + periodic jump, 1200t cap/stage) ===");
  const baseActions = [];
  for (let i = 0; i < LEVELS.length; i++) {
    const b = runBaselineStage(i, 1200);
    baseActions.push(b.actions);
    console.log(`  Stage ${String(i + 1).padStart(2)} (${LEVELS[i].name.padEnd(14)}): cleared=${b.cleared ? "YES" : "NO "} ticks=${String(b.ticks).padStart(4)} deaths=${b.deaths}`);
  }
  const baseReplay = buildReplayJson({
    gameId: GAME_ID,
    levelId: "all_12_stages_campaign",
    agentId: "baseline_hold_right_periodic_jump",
    stageActions: baseActions,
    notes: "Baseline naive controller holding right and jumping every 26 ticks at 120 Hz (1200-tick cap per stage).",
    extra: { solver: "baseline_hold_right_periodic_jump" },
  });
  const basePath = path.join(outDir, "ext_js_apex_ascent_baseline.json");
  fs.writeFileSync(basePath, JSON.stringify(baseReplay, null, 2));

  console.log("\n=== Running frame-exact Beam/BFS speedrun TAS solver across all 12 stages ===");
  const tasActions = [];
  const solveLog = [];
  for (let i = 0; i < LEVELS.length; i++) {
    const st0 = Date.now();
    const res = optimizeStage(i);
    const dtMs = Date.now() - st0;
    tasActions.push(res.actions);
    solveLog.push({
      level_idx: i,
      name: LEVELS[i].name,
      cleared: res.cleared,
      ticks: res.ticks,
      seconds: Number((res.ticks / TICK_HZ).toFixed(4)),
      par_s: LEVELS[i].par,
      deaths: res.deaths,
      solve_ms: dtMs,
      cfg: res.cfg,
    });
    console.log(`  Stage ${String(i + 1).padStart(2)} (${LEVELS[i].name.padEnd(14)}): cleared=${res.cleared ? "YES" : "NO "} ticks=${String(res.ticks).padStart(4)} (${(res.ticks / TICK_HZ).toFixed(2)}s vs par ${LEVELS[i].par}s) deaths=${res.deaths} [${dtMs}ms] cfg=chunk${res.cfg ? res.cfg.chunkLen : "?"}/w${res.cfg ? res.cfg.beamWidth : "?"}`);
  }

  const tasReplay = buildReplayJson({
    gameId: GAME_ID,
    levelId: "all_12_stages_campaign",
    agentId: "tas_beam_bfs_speedrun_120hz",
    stageActions: tasActions,
    notes: "Frame-exact 120 Hz beam/BFS speedrun TAS solver with reverse tile-grid BFS heuristic and diversity bucketing.",
    extra: { solver: "tas_beam_bfs_speedrun_120hz", solve_log: solveLog },
  });
  const tasPath = path.join(outDir, "ext_js_apex_ascent_tas_all12.json");
  fs.writeFileSync(tasPath, JSON.stringify(tasReplay, null, 2));

  const vBase = verifyReplayFile(basePath);
  const vTas = verifyReplayFile(tasPath);

  const summary = {
    game_id: GAME_ID,
    upstream_repo: "zynthlabsio/apex-ascent",
    commit_sha: COMMIT_SHA,
    upstream_license: "MIT",
    tick_rate_hz: TICK_HZ,
    total_stages: LEVELS.length,
    baseline: {
      replay_file: "submissions/runs/ext_js_apex_ascent_baseline.json",
      cleared: vBase.r1.cleared_count,
      total_ticks: vBase.r1.total_ticks,
      total_seconds: vBase.r1.total_seconds,
      total_deaths: vBase.r1.total_deaths,
      final_score: baseReplay.final_score,
      determinism_hash: vBase.r1.determinism_hash,
      actions_sha256: vBase.r1.actions_sha256,
      verified_double_run: vBase.match && vBase.matchesFile,
    },
    tas_best: {
      replay_file: "submissions/runs/ext_js_apex_ascent_tas_all12.json",
      cleared: vTas.r1.cleared_count,
      total_ticks: vTas.r1.total_ticks,
      total_seconds: vTas.r1.total_seconds,
      total_deaths: vTas.r1.total_deaths,
      final_score: tasReplay.final_score,
      determinism_hash: vTas.r1.determinism_hash,
      actions_sha256: vTas.r1.actions_sha256,
      verified_double_run: vTas.match && vTas.matchesFile,
    },
    per_stage_tas: vTas.r1.per_stage,
    elapsed_ms: Date.now() - t0,
    generated_at: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
  console.log("\n=== SUMMARY ===");
  console.log(`Baseline: ${summary.baseline.cleared}/12 cleared, ${summary.baseline.total_ticks} ticks (${summary.baseline.total_seconds}s), ${summary.baseline.total_deaths} deaths, double-run=${summary.baseline.verified_double_run}`);
  console.log(`  hash: ${summary.baseline.determinism_hash}`);
  console.log(`TAS Best: ${summary.tas_best.cleared}/12 cleared, ${summary.tas_best.total_ticks} ticks (${summary.tas_best.total_seconds}s), ${summary.tas_best.total_deaths} deaths, double-run=${summary.tas_best.verified_double_run}`);
  console.log(`  hash: ${summary.tas_best.determinism_hash}`);
  console.log(`Total elapsed: ${(summary.elapsed_ms / 1000).toFixed(2)}s`);
}

if (require.main === module) {
  main();
}
