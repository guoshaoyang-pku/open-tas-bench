// Baseline + frame-exact Beam/BFS speedrun TAS solver for ext_js_canvas_sidescroller
// Double-run SHA-256 verified against upstream src/logic.ts + src/engine/
import fs from "node:fs";
import path from "node:path";
import {
  ACTIONS,
  COMMIT_SHA,
  DEFAULT_LEVEL_ID,
  GAME_ID,
  TICK_RATE_HZ,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  cloneGame,
  createGame,
  getLevelMeta,
  replayActions,
  rleActions,
  stepGame,
} from "./adapter.mjs";

const OUT_DIR = "/tmp/open-tas-bench/harness/adapters/ext_js_canvas_sidescroller";
const RUNS_DIR = "/tmp/open-tas-bench/submissions/runs";
fs.mkdirSync(RUNS_DIR, { recursive: true });

function runBaseline(levelId, maxTicks = 1200) {
  const t0 = Date.now();
  const g = createGame(levelId);
  const actions = [];
  let prevJump = false;

  for (let t = 0; t < maxTicks; t++) {
    let wantJump = false;
    // Simple human-like greedy runner: hold right, jump when grounded and close to a platform right edge
    if (g.olive.grounded) {
      for (const r of g.world.rects) {
        if (g.olive.pos.x >= r.x && g.olive.pos.x <= r.x + r.w && Math.abs(g.olive.pos.y + g.olive.radius - r.y) < 15) {
          const distToEdge = r.x + r.w - g.olive.pos.x;
          if (distToEdge < 36) {
            wantJump = true;
          }
          break;
        }
      }
    } else if (prevJump && g.olive.vel.y < 0) {
      // Keep jump held while rising
      wantJump = true;
    }

    const action = wantJump ? "RJ" : "R";
    prevJump = wantJump;
    actions.push(action);
    stepGame(g, action);
    if (g.status === "won" || g.status === "lost") break;
  }

  return { actions, elapsedMs: Date.now() - t0 };
}

function scoreState(g, meta) {
  const x = g.olive.pos.x;
  const y = g.olive.pos.y;
  const vx = g.olive.vel.x;
  const vy = g.olive.vel.y;

  // Primary: horizontal progress toward bowl interior + speed
  // Small height preference so the olive tracks efficiently toward bowl surface near the end
  let s = x + vx * 0.14;
  if (x > meta.bowl_x - 260 * meta.scale) {
    // Near bowl: strongly reward aligning to enter bowl and falling into surface
    const distY = Math.max(0, meta.bowl_surface - (y + g.olive.radius));
    s += 300 - distY * 0.35;
    if (x > meta.bowl_x && x < meta.bowl_x + meta.bowl_w) {
      s += 250 + Math.max(0, vy) * 0.25;
    }
  } else {
    // Avoid wasting huge altitude above playfield
    if (y < meta.bowl_surface - 220 * meta.scale) {
      s -= (meta.bowl_surface - 220 * meta.scale - y) * 0.2;
    }
  }
  return s;
}

function runBeamTAS(levelId, { beamWidth = 2400, maxTicks = 600 } = {}) {
  const t0 = Date.now();
  const meta = getLevelMeta(levelId);
  const start = createGame(levelId);

  // Store parent chain compactly to avoid copying action arrays per node
  let beam = [{ g: start, parent: -1, action: null, score: scoreState(start, meta) }];
  const layers = [beam];
  let expandedNodes = 0;

  for (let tick = 0; tick < maxTicks; tick++) {
    const nextMap = new Map();
    let bestWin = null;

    for (let i = 0; i < beam.length; i++) {
      const node = beam[i];
      for (let aIdx = 0; aIdx < ACTIONS.length; aIdx++) {
        const action = ACTIONS[aIdx];
        const ng = cloneGame(node.g);
        stepGame(ng, action);
        expandedNodes++;

        if (ng.status === "lost") continue;
        if (ng.status === "won") {
          const candidate = { g: ng, parent: i, action, tick: tick + 1 };
          if (!bestWin || ng.olive.pos.x < bestWin.g.olive.pos.x) {
            bestWin = candidate;
          }
          continue;
        }

        // Exact-enough bucket to keep diverse trajectories (including cutJump & coyote timing)
        const bx = Math.round(ng.olive.pos.x / 3);
        const by = Math.round(ng.olive.pos.y / 4);
        const bvx = Math.round(ng.olive.vel.x / 18);
        const bvy = Math.round(ng.olive.vel.y / 28);
        const bt = ng.grounded ? 1 : 0;
        const bj = ng.prevJumpHeld ? 1 : 0;
        const bc = ng.timeSinceGround <= 0.1 ? 1 : 0;
        const bbuf = ng.timeSincePress <= 0.12 ? 1 : 0;
        const key = `${bx}|${by}|${bvx}|${bvy}|${bt}|${bj}|${bc}|${bbuf}`;

        const sc = scoreState(ng, meta);
        const prev = nextMap.get(key);
        if (!prev || sc > prev.score) {
          nextMap.set(key, { g: ng, parent: i, action, score: sc });
        }
      }
    }

    if (bestWin) {
      // Reconstruct exact frame-by-frame action sequence
      const actions = new Array(bestWin.tick);
      let cur = bestWin;
      let layerIdx = bestWin.tick - 1;
      while (layerIdx >= 0) {
        actions[layerIdx] = cur.action;
        cur = layers[layerIdx][cur.parent];
        layerIdx--;
      }
      return {
        found: true,
        actions,
        expandedNodes,
        elapsedMs: Date.now() - t0,
        beamWidth,
      };
    }

    const nextList = Array.from(nextMap.values());
    nextList.sort((a, b) => b.score - a.score);
    if (nextList.length > beamWidth) nextList.length = beamWidth;

    if (nextList.length === 0) break;
    // Free references to old game objects except needed parent/action for reconstruction
    for (let i = 0; i < beam.length; i++) {
      beam[i] = { parent: beam[i].parent, action: beam[i].action };
    }
    beam = nextList;
    layers.push(beam);
  }

  return { found: false, actions: [], expandedNodes, elapsedMs: Date.now() - t0, beamWidth };
}

function buildSubmission({ levelId, agentId, actions, replay1, replay2, notes, extra }) {
  if (replay1.determinism_hash !== replay2.determinism_hash) {
    throw new Error(`DETERMINISM MISMATCH for ${agentId}: ${replay1.determinism_hash} != ${replay2.determinism_hash}`);
  }
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: replay1.ticks,
    frames_or_moves: replay1.ticks,
    metric_label: "ticks",
    higher_is_better: false,
    determinism_hash: replay1.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      cleared: replay1.cleared,
      deaths: replay1.deaths,
      status: replay1.status,
      seconds: Number((replay1.ticks / TICK_RATE_HZ).toFixed(4)),
      double_run_hash_match: true,
      double_run_hash_2: replay2.determinism_hash,
      actions_rle: rleActions(actions),
      final_x: Number(replay1.final_state.x.toFixed(4)),
      final_y: Number(replay1.final_state.y.toFixed(4)),
      final_tray_x: Number(replay1.final_state.trayX.toFixed(4)),
      ...extra,
    },
  };
}

// Run both baseline and beam/BFS speedrun TAS
const levelId = DEFAULT_LEVEL_ID;

const baseRes = runBaseline(levelId, 1200);
const baseR1 = replayActions(levelId, baseRes.actions);
const baseR2 = replayActions(levelId, baseRes.actions);

const baseSub = buildSubmission({
  levelId,
  agentId: "baseline_right_jump",
  actions: baseRes.actions,
  replay1: baseR1,
  replay2: baseR2,
  notes: `m2-md/canvas-side-scroller-from-scratch (${COMMIT_SHA}) 60Hz baseline greedy runner on ${levelId}: cleared=${baseR1.cleared}, ticks=${baseR1.ticks}, deaths=${baseR1.deaths}.`,
  extra: {
    agent_tier: "baseline",
    elapsed_ms: baseRes.elapsedMs,
  },
});

const tasRes = runBeamTAS(levelId, { beamWidth: 2400, maxTicks: 600 });
if (!tasRes.found) {
  throw new Error("TAS beam solver did not find a winning sequence!");
}
const tasR1 = replayActions(levelId, tasRes.actions);
const tasR2 = replayActions(levelId, tasRes.actions);

const tasSub = buildSubmission({
  levelId,
  agentId: "tas_beam_speedrun_v1",
  actions: tasRes.actions,
  replay1: tasR1,
  replay2: tasR2,
  notes: `m2-md/canvas-side-scroller-from-scratch (${COMMIT_SHA}) 60Hz pure TRUE-TAS beam/BFS speedrun on ${levelId}: cleared=${tasR1.cleared}, ticks=${tasR1.ticks}, deaths=${tasR1.deaths} (baseline: cleared=${baseR1.cleared}, ticks=${baseR1.ticks}, deaths=${baseR1.deaths}).`,
  extra: {
    agent_tier: "tas",
    beam_width: tasRes.beamWidth,
    expanded_nodes: tasRes.expandedNodes,
    elapsed_ms: tasRes.elapsedMs,
    baseline_cleared: baseR1.cleared,
    baseline_ticks: baseR1.ticks,
    baseline_deaths: baseR1.deaths,
    tick_delta_vs_baseline: tasR1.ticks - baseR1.ticks,
  },
});

const basePath = path.join(RUNS_DIR, `${GAME_ID}_baseline_${levelId}.json`);
const tasPath = path.join(RUNS_DIR, `${GAME_ID}_tas_${levelId}.json`);
fs.writeFileSync(basePath, JSON.stringify(baseSub, null, 2) + "\n");
fs.writeFileSync(tasPath, JSON.stringify(tasSub, null, 2) + "\n");

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  upstream_license: UPSTREAM_LICENSE,
  commit_sha: COMMIT_SHA,
  tick_rate_hz: TICK_RATE_HZ,
  level_id: levelId,
  baseline: {
    run_file: path.basename(basePath),
    agent_id: baseSub.agent_id,
    cleared: baseR1.cleared,
    ticks: baseR1.ticks,
    seconds: Number((baseR1.ticks / TICK_RATE_HZ).toFixed(4)),
    deaths: baseR1.deaths,
    determinism_hash: baseR1.determinism_hash,
    double_run_verified: baseR1.determinism_hash === baseR2.determinism_hash,
    actions_rle: rleActions(baseRes.actions),
    elapsed_ms: baseRes.elapsedMs,
  },
  tas: {
    run_file: path.basename(tasPath),
    agent_id: tasSub.agent_id,
    cleared: tasR1.cleared,
    ticks: tasR1.ticks,
    seconds: Number((tasR1.ticks / TICK_RATE_HZ).toFixed(4)),
    deaths: tasR1.deaths,
    determinism_hash: tasR1.determinism_hash,
    double_run_verified: tasR1.determinism_hash === tasR2.determinism_hash,
    beam_width: tasRes.beamWidth,
    expanded_nodes: tasRes.expandedNodes,
    actions_rle: rleActions(tasRes.actions),
    elapsed_ms: tasRes.elapsedMs,
  },
};

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
