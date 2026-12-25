import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMMIT_SHA,
  DEFAULT_CONFIG,
  DEFAULT_MAX_TICKS,
  DEFAULT_TARGET_PIPES,
  GAME_ID,
  Sim,
  UPSTREAM_REPO,
  getNextPipe,
  replayEpisode,
} from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.argv[2] || path.join(__dirname, "runs");
const SUMMARY_OUT = process.argv[3] || path.join(__dirname, "summary.json");
const TARGET_PIPES = Number(process.env.TARGET_PIPES || DEFAULT_TARGET_PIPES);
const MAX_TICKS = Number(process.env.MAX_TICKS || DEFAULT_MAX_TICKS);
const SEEDS = [42, 99];

function circleRect(cx, cy, cr, rx, ry, rw, rh) {
  const nx = Math.max(rx, Math.min(cx, rx + rw));
  const ny = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < cr * cr;
}

function isAliveAndMargin(cfg, by, activePipes) {
  const r = cfg.birdRadius;
  const topWall = by - r;
  const botWall = cfg.worldHeight - (by + r);
  if (topWall < 0 || botWall < 0) return -1;
  let minMargin = Math.min(topWall, botWall);
  const bx = cfg.birdX;
  for (let i = 0; i < activePipes.length; i++) {
    const p = activePipes[i];
    if (circleRect(bx, by, r, p.x, 0, cfg.pipeWidth, p.gapY)) return -1;
    const bottomY = p.gapY + p.gapH;
    if (circleRect(bx, by, r, p.x, bottomY, cfg.pipeWidth, cfg.worldHeight - bottomY)) return -1;
    const gm = Math.min(by - r - p.gapY, bottomY - (by + r));
    if (gm < minMargin) minMargin = gm;
  }
  return minMargin;
}

/**
 * Naive single-pipe reactive baseline:
 * Flaps when birdY falls below the current next pipe's gap center (no lookahead).
 */
function solveBaseline(seed, cfg, targetPipes, maxTicks) {
  const sim = new Sim(seed, cfg);
  const actions = [];
  while (sim.alive && sim.tick < maxTicks && sim.score < targetPipes) {
    const np = getNextPipe(sim);
    const targetY = np ? np.gapY + np.gapH * 0.52 : cfg.birdStartY;
    if (sim.startGrace) {
      // Wait until first pipe approaches within 160px or bird is below target
      if (!np || np.x - cfg.birdX < 180 || sim.birdY > targetY) {
        const ev = { tick: sim.tick, action: "flap" };
        sim.queueInput(ev);
        actions.push(ev);
      }
    } else if (sim.birdY > targetY && sim.birdVY > -40) {
      const ev = { tick: sim.tick, action: "flap" };
      sim.queueInput(ev);
      actions.push(ev);
    }
    sim.step();
  }
  return actions;
}

/**
 * Build the exact deterministic pipe timeline using unmodified Sim(noFail=true).
 * Since scroll speed and pipe passing depend only on tick (not birdY), every
 * surviving trajectory sees the exact same active pipes at every tick t.
 */
function buildTimeline(seed, cfg, targetPipes, maxTicks) {
  const sim = new Sim(seed, cfg, true);
  const timeline = [];
  const r = cfg.birdRadius;
  const bx = cfg.birdX;
  while (sim.tick < maxTicks && sim.score < targetPipes) {
    sim.step();
    const active = [];
    for (const p of sim.pipes) {
      if (p.x + cfg.pipeWidth < bx - r) continue;
      if (p.x > bx + r) break;
      active.push({ x: p.x, gapY: p.gapY, gapH: p.gapH });
    }
    timeline.push({ score: sim.score, active });
  }
  return timeline;
}

/**
 * Exact-physics forward DP / Pareto beam search minimizing total flaps to clear
 * targetPipes with zero deaths, breaking ties by maximizing minimum clearance margin.
 * Enforces minFlapGap=3 ticks so replays satisfy upstream validateInputCadence().
 */
function solveTasMinFlap(seed, cfg, targetPipes, maxTicks, opts = {}) {
  const yBinPx = opts.yBinPx ?? 2;
  const minFlapGap = opts.minFlapGap ?? 3; // 3 ticks @ 60Hz = 50ms
  const maxVy = opts.maxVy ?? 1400;
  const dt = 1 / cfg.tickHz;
  const gDt = cfg.gravity * dt; // exact 25 at default config
  const flapVy = -cfg.flapImpulse; // exact -420

  const timeline = buildTimeline(seed, cfg, targetPipes, maxTicks);
  const totalTicks = timeline.length;

  // Parent trace tables per tick for exact reconstruction
  const parentIdxArr = new Array(totalTicks);
  const parentFlapArr = new Array(totalTicks);

  // State representation per tick:
  // Map<key:number, { y, vy, grace, cd, flaps, minM, idx }>
  // key packs: (yBin << 12) | ((vyIdx & 0x3f) << 6) | (cd << 1) | grace
  // Actually vyIdx = Math.round((vy + 500) / 5) fits in 9 bits -> use BigInt or double key string-free
  const makeKey = (yBin, vy, grace, cd) => {
    const vyInt = Math.round(vy - flapVy); // 0..1200 in steps of 25
    const vySlot = Math.round(vyInt / 25); // 0..80
    // grace=1 only has vy=0, cd=0
    return ((yBin * 128 + vySlot) * 8 + (cd & 3) * 2 + (grace & 1));
  };

  let frontier = [
    {
      y: cfg.birdStartY,
      vy: 0,
      grace: 1,
      cd: 0,
      flaps: 0,
      minM: cfg.worldHeight,
      idx: 0,
    },
  ];

  const t0 = Date.now();
  let peakFrontier = 1;

  for (let t = 0; t < totalTicks; t++) {
    const { active } = timeline[t];
    const nextMap = new Map();
    const pIdxList = [];
    const pFlapList = [];
    let nextCount = 0;

    // Track best state per cell (we'll assign final idx via lookup array)
    const nextStates = [];

    for (let i = 0; i < frontier.length; i++) {
      const s = frontier[i];

      // Branch 0: no flap
      {
        const nGrace = s.grace;
        let nVy = nGrace ? 0 : s.vy + gDt;
        let nY = nGrace ? s.y : s.y + nVy * dt;
        const nCd = s.cd > 0 ? s.cd - 1 : 0;
        if (nVy <= maxVy) {
          const margin = isAliveAndMargin(cfg, nY, active);
          if (margin >= 0) {
            const nMinM = margin < s.minM ? margin : s.minM;
            const yBin = Math.floor(nY / yBinPx);
            const key = makeKey(yBin, nVy, nGrace, nCd);
            const prev = nextMap.get(key);
            if (
              prev === undefined ||
              s.flaps < nextStates[prev].flaps ||
              (s.flaps === nextStates[prev].flaps && nMinM > nextStates[prev].minM)
            ) {
              if (prev === undefined) {
                const slot = nextStates.length;
                nextMap.set(key, slot);
                nextStates.push({
                  y: nY,
                  vy: nVy,
                  grace: nGrace,
                  cd: nCd,
                  flaps: s.flaps,
                  minM: nMinM,
                  idx: slot,
                });
                pIdxList.push(s.idx);
                pFlapList.push(0);
              } else {
                const st = nextStates[prev];
                st.y = nY;
                st.vy = nVy;
                st.grace = nGrace;
                st.cd = nCd;
                st.flaps = s.flaps;
                st.minM = nMinM;
                pIdxList[prev] = s.idx;
                pFlapList[prev] = 0;
              }
            }
          }
        }
      }

      // Branch 1: flap (if cooldown allows)
      if (s.cd === 0) {
        const nVy = flapVy + gDt; // -420 + 25 = -395
        const nY = s.y + nVy * dt;
        const nFlaps = s.flaps + 1;
        const nCd = minFlapGap - 1;
        const margin = isAliveAndMargin(cfg, nY, active);
        if (margin >= 0) {
          const nMinM = margin < s.minM ? margin : s.minM;
          const yBin = Math.floor(nY / yBinPx);
          const key = makeKey(yBin, nVy, 0, nCd);
          const prev = nextMap.get(key);
          if (
            prev === undefined ||
            nFlaps < nextStates[prev].flaps ||
            (nFlaps === nextStates[prev].flaps && nMinM > nextStates[prev].minM)
          ) {
            if (prev === undefined) {
              const slot = nextStates.length;
              nextMap.set(key, slot);
              nextStates.push({
                y: nY,
                vy: nVy,
                grace: 0,
                cd: nCd,
                flaps: nFlaps,
                minM: nMinM,
                idx: slot,
              });
              pIdxList.push(s.idx);
              pFlapList.push(1);
            } else {
              const st = nextStates[prev];
              st.y = nY;
              st.vy = nVy;
              st.grace = 0;
              st.cd = nCd;
              st.flaps = nFlaps;
              st.minM = nMinM;
              pIdxList[prev] = s.idx;
              pFlapList[prev] = 1;
            }
          }
        }
      }
    }

    if (nextStates.length === 0) {
      throw new Error(`DP frontier collapsed at tick=${t} (seed=${seed}, score=${timeline[t].score})`);
    }
    if (nextStates.length > peakFrontier) peakFrontier = nextStates.length;

    parentIdxArr[t] = Int32Array.from(pIdxList);
    parentFlapArr[t] = Uint8Array.from(pFlapList);
    frontier = nextStates;
    nextCount = nextStates.length;
    void nextCount;
  }

  // Pick best terminal state: min flaps, then max minClearance
  let best = frontier[0];
  for (let i = 1; i < frontier.length; i++) {
    const s = frontier[i];
    if (s.flaps < best.flaps || (s.flaps === best.flaps && s.minM > best.minM)) {
      best = s;
    }
  }

  // Reconstruct actions
  const actions = [];
  let curIdx = best.idx;
  for (let t = totalTicks - 1; t >= 0; t--) {
    const didFlap = parentFlapArr[t][curIdx];
    if (didFlap) actions.push({ tick: t, action: "flap" });
    curIdx = parentIdxArr[t][curIdx];
  }
  actions.reverse();

  return {
    actions,
    search_ms: Date.now() - t0,
    peak_frontier: peakFrontier,
    dp_best_flaps: best.flaps,
    dp_best_min_clearance_px: Number(best.minM.toFixed(4)),
    y_bin_px: yBinPx,
  };
}

function writeAndVerifyRun({ mode, seed, agentId, actions, searchMeta, outFile }) {
  // Independent double-run verification using unmodified upstream Sim
  const run1 = replayEpisode(seed, actions, { targetPipes: TARGET_PIPES, maxTicks: MAX_TICKS });
  const run2 = replayEpisode(seed, actions, { targetPipes: TARGET_PIPES, maxTicks: MAX_TICKS });

  const match =
    run1.determinism_hash === run2.determinism_hash &&
    run1.actions_sha256 === run2.actions_sha256 &&
    run1.score === run2.score &&
    run1.ticks === run2.ticks &&
    run1.alive === run2.alive &&
    run1.upstream_replay_match &&
    run2.upstream_replay_match;

  if (!match) {
    throw new Error(`Double-run determinism mismatch for ${mode} seed=${seed}!`);
  }

  const verifiedAt = new Date().toISOString();
  const payload = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `pipes_${TARGET_PIPES}_s${seed}`,
    rng_seed: seed,
    tick_rate_hz: DEFAULT_CONFIG.tickHz,
    actions: run1.actions,
    final_score: run1.score,
    frames_or_moves: run1.ticks,
    metric_label: "pipes_cleared",
    higher_is_better: true,
    determinism_hash: run1.determinism_hash,
    agent_id: agentId,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes: `${UPSTREAM_REPO} (${COMMIT_SHA.slice(0, 12)}) ${mode} run, target=${TARGET_PIPES} pipes, flaps=${run1.flaps}, deaths=${run1.deaths}, cadence_valid=${run1.cadence_valid}`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: "MIT",
      mode,
      target_pipes: TARGET_PIPES,
      pipes_cleared: run1.pipes_cleared,
      cleared_target: run1.cleared_target,
      alive: run1.alive,
      deaths: run1.deaths,
      death_cause: run1.death_cause,
      die_tick: run1.die_tick,
      flaps: run1.flaps,
      ticks: run1.ticks,
      duration_sec: Number((run1.ticks / DEFAULT_CONFIG.tickHz).toFixed(3)),
      min_clearance_px: run1.min_clearance_px,
      cadence_valid: run1.cadence_valid,
      upstream_replay_match: run1.upstream_replay_match,
      actions_sha256: run1.actions_sha256,
      search: searchMeta || null,
    },
  };

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + "\n", "utf8");

  return {
    file: path.basename(outFile),
    mode,
    seed,
    agent_id: agentId,
    final_score: run1.score,
    pipes_cleared: run1.pipes_cleared,
    cleared_target: run1.cleared_target,
    deaths: run1.deaths,
    death_cause: run1.death_cause,
    flaps: run1.flaps,
    ticks: run1.ticks,
    min_clearance_px: run1.min_clearance_px,
    cadence_valid: run1.cadence_valid,
    upstream_replay_match: run1.upstream_replay_match,
    actions_sha256: run1.actions_sha256,
    determinism_hash: run1.determinism_hash,
    verified_double_run: true,
    search: searchMeta || null,
  };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];

  for (const seed of SEEDS) {
    console.log(`\n=== Seed ${seed} (target=${TARGET_PIPES} pipes) ===`);

    // 1. Baseline
    const baseActions = solveBaseline(seed, DEFAULT_CONFIG, TARGET_PIPES, MAX_TICKS);
    const baseRes = writeAndVerifyRun({
      mode: "baseline",
      seed,
      agentId: "flappy_remix_baseline_v1",
      actions: baseActions,
      searchMeta: { policy: "reactive_single_pipe_center" },
      outFile: path.join(OUT_DIR, `ext_js_flappy_remix_baseline_s${seed}.json`),
    });
    console.log(
      `[baseline s${seed}] pipes=${baseRes.pipes_cleared} deaths=${baseRes.deaths} flaps=${baseRes.flaps} ticks=${baseRes.ticks} minClear=${baseRes.min_clearance_px}px cadence=${baseRes.cadence_valid} hash=${baseRes.determinism_hash.slice(0, 18)}...`,
    );
    results.push(baseRes);

    // 2. TAS min-flap DP
    const tas = solveTasMinFlap(seed, DEFAULT_CONFIG, TARGET_PIPES, MAX_TICKS, { yBinPx: 2, minFlapGap: 3 });
    const tasRes = writeAndVerifyRun({
      mode: "tas",
      seed,
      agentId: "flappy_remix_tas_v1_minflap",
      actions: tas.actions,
      searchMeta: {
        policy: "exact_physics_forward_dp_minflap_maxmargin",
        y_bin_px: tas.y_bin_px,
        min_flap_gap_ticks: 3,
        search_ms: tas.search_ms,
        peak_frontier: tas.peak_frontier,
      },
      outFile: path.join(OUT_DIR, `ext_js_flappy_remix_tas_s${seed}.json`),
    });
    console.log(
      `[tas      s${seed}] pipes=${tasRes.pipes_cleared} deaths=${tasRes.deaths} flaps=${tasRes.flaps} ticks=${tasRes.ticks} minClear=${tasRes.min_clearance_px}px cadence=${tasRes.cadence_valid} search=${tas.search_ms}ms hash=${tasRes.determinism_hash.slice(0, 18)}...`,
    );
    results.push(tasRes);
  }

  fs.writeFileSync(SUMMARY_OUT, JSON.stringify(results, null, 2) + "\n", "utf8");
  console.log(`\nWrote summary to ${SUMMARY_OUT}`);
}

main();
