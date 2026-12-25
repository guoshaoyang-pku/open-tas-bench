import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BIRD_FLAP,
  BIRD_GRAVITY,
  BIRD_H,
  BIRD_RADIUS,
  BIRD_REST_Y,
  BIRD_X,
  BIRD_Y_START,
  COMMIT_SHA,
  DEFAULT_MAX_TICKS,
  DEFAULT_TARGET_PIPES,
  GAME_ID,
  GROUND_Y,
  PIPE_GAP,
  PIPE_H,
  PIPE_W,
  STATE_PLAY,
  TICK_RATE_HZ,
  UPSTREAM_REPO,
  createGame,
  getNextPipe,
  replayEpisode,
  step,
  tap,
} from "./adapter.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.argv[2] || path.join(__dirname, "runs");
const SUMMARY_OUT = process.argv[3] || path.join(__dirname, "summary.json");
const TARGET_PIPES = Number(process.env.TARGET_PIPES || DEFAULT_TARGET_PIPES);
const MAX_TICKS = Number(process.env.MAX_TICKS || DEFAULT_MAX_TICKS);
const SEEDS = [42, 99];

function marginIfAlive(by, activePipes) {
  if (by >= BIRD_REST_Y) return -1;
  let minMargin = Math.min(by - BIRD_H / 2, GROUND_Y - (by + BIRD_H / 2));
  for (let i = 0; i < activePipes.length; i++) {
    const p = activePipes[i];
    const topGap = p.y + PIPE_H;
    const botGap = topGap + PIPE_GAP;
    if (by - BIRD_RADIUS < topGap || by + BIRD_RADIUS > botGap) return -1;
    const gm = Math.min(by - BIRD_RADIUS - topGap, botGap - (by + BIRD_RADIUS));
    if (gm < minMargin) minMargin = gm;
  }
  return minMargin;
}

/**
 * Naive single-pipe reactive baseline (no lookahead):
 * Flaps at tick 0 to start playing, then flaps whenever birdY falls below
 * the next pipe gap center (or start Y before the first pipe spawns).
 */
function solveBaseline(seed, targetPipes, maxTicks) {
  let state = createGame(seed >>> 0, 0);
  const actions = [];
  while (state.frame < maxTicks && state.score < targetPipes && state.gameState !== 2) {
    let doFlap = false;
    if (state.frame === 0) {
      doFlap = true;
    } else {
      const np = getNextPipe(state);
      const targetY = np ? np.y + PIPE_H + PIPE_GAP * 0.52 : BIRD_Y_START;
      if (state.birdY > targetY && state.birdVelocity > -0.5) {
        doFlap = true;
      }
    }
    if (doFlap) {
      actions.push({ tick: state.frame, action: "flap" });
      state = tap(state).state;
    }
    state = step(state).state;
  }
  return actions;
}

/**
 * Build the exact deterministic pipe timeline starting from tick-0 tap.
 * Because pipe spawns, speeds, and scoring depend only on score/frame/randomState
 * (and never on birdY), resetting birdY away from pipes before each step yields
 * the exact active pipe set seen by every surviving trajectory.
 */
function buildTimeline(seed, targetPipes, maxTicks) {
  let state = tap(createGame(seed >>> 0, 0)).state;
  const timeline = [];
  while (state.frame < maxTicks && state.score < targetPipes) {
    // Keep the bird safely alive at y=300 without altering pipe/score/rng fields
    const probe = {
      ...state,
      gameState: STATE_PLAY,
      birdY: 300,
      birdVelocity: 0,
      grounded: false,
    };
    state = step(probe).state;
    const active = [];
    for (const p of state.pipes) {
      const overlapsX = BIRD_X - BIRD_RADIUS < p.x + PIPE_W && BIRD_X + BIRD_RADIUS > p.x;
      if (overlapsX) active.push({ x: p.x, y: p.y });
    }
    timeline.push({ score: state.score, active });
  }
  return timeline;
}

/**
 * Exact-physics forward DP minimizing total flaps to clear targetPipes with 0 deaths,
 * breaking ties by maximizing minimum clearance margin (px).
 * Enforces minFlapGap=3 ticks (50 ms @ 60 Hz).
 */
function solveTasMinFlap(seed, targetPipes, maxTicks, opts = {}) {
  const yBinPx = opts.yBinPx ?? 2;
  const minFlapGap = opts.minFlapGap ?? 3;
  const t0 = Date.now();

  const timeline = buildTimeline(seed, targetPipes, maxTicks);
  const totalTicks = timeline.length;

  const parentIdxArr = new Array(totalTicks);
  const parentFlapArr = new Array(totalTicks);

  // Tick 0: mandatory tap to transition STATE_READY -> STATE_PLAY
  let frontier = [
    {
      y: BIRD_Y_START,
      vy: 0,
      cd: 0,
      flaps: 0,
      minM: GROUND_Y,
      idx: 0,
    },
  ];
  let peakFrontier = 1;

  for (let t = 0; t < totalTicks; t++) {
    const { active } = timeline[t];
    const nextMap = new Map();
    const pIdxList = [];
    const pFlapList = [];
    let nextCount = 0;

    const consider = (ny, nvy, ncd, nflaps, nminM, pIdx, didFlap) => {
      const yBin = Math.floor(ny / yBinPx);
      const vySlot = Math.round((nvy + 10) * 100); // exact integer slot for 0.28 increments
      const key = (yBin * 4096 + (vySlot & 4095)) * 8 + (ncd & 7);
      const prev = nextMap.get(key);
      if (
        prev === undefined ||
        nflaps < prev.flaps ||
        (nflaps === prev.flaps && nminM > prev.minM)
      ) {
        let slotIdx;
        if (prev === undefined) {
          slotIdx = nextCount++;
          pIdxList.push(pIdx);
          pFlapList.push(didFlap);
        } else {
          slotIdx = prev.idx;
          pIdxList[slotIdx] = pIdx;
          pFlapList[slotIdx] = didFlap;
        }
        nextMap.set(key, { y: ny, vy: nvy, cd: ncd, flaps: nflaps, minM: nminM, idx: slotIdx });
      }
    };

    for (let i = 0; i < frontier.length; i++) {
      const s = frontier[i];
      if (t === 0) {
        // Must tap on tick 0 to enter STATE_PLAY
        let nvy = -BIRD_FLAP + BIRD_GRAVITY;
        let ny = s.y + nvy;
        if (ny - BIRD_H / 2 <= 0) {
          ny = BIRD_H / 2;
          nvy = Math.max(0, nvy);
        }
        const m = marginIfAlive(ny, active);
        if (m >= 0) {
          consider(ny, nvy, minFlapGap - 1, 1, Math.min(s.minM, m), s.idx, 1);
        }
        continue;
      }

      // Option 0: coast (no flap)
      {
        let nvy = s.vy + BIRD_GRAVITY;
        let ny = s.y + nvy;
        if (ny < BIRD_REST_Y) {
          if (ny - BIRD_H / 2 <= 0) {
            ny = BIRD_H / 2;
            nvy = Math.max(0, nvy);
          }
          const m = marginIfAlive(ny, active);
          if (m >= 0) {
            consider(ny, nvy, s.cd > 0 ? s.cd - 1 : 0, s.flaps, Math.min(s.minM, m), s.idx, 0);
          }
        }
      }

      // Option 1: flap (if cooldown elapsed)
      if (s.cd === 0) {
        let nvy = -BIRD_FLAP + BIRD_GRAVITY;
        let ny = s.y + nvy;
        if (ny < BIRD_REST_Y) {
          if (ny - BIRD_H / 2 <= 0) {
            ny = BIRD_H / 2;
            nvy = Math.max(0, nvy);
          }
          const m = marginIfAlive(ny, active);
          if (m >= 0) {
            consider(ny, nvy, minFlapGap - 1, s.flaps + 1, Math.min(s.minM, m), s.idx, 1);
          }
        }
      }
    }

    parentIdxArr[t] = Int32Array.from(pIdxList);
    parentFlapArr[t] = Uint8Array.from(pFlapList);
    frontier = Array.from(nextMap.values());
    if (frontier.length > peakFrontier) peakFrontier = frontier.length;
    if (frontier.length === 0) {
      throw new Error(`DP frontier went empty at tick ${t} (seed=${seed})`);
    }
  }

  let best = frontier[0];
  for (let i = 1; i < frontier.length; i++) {
    const s = frontier[i];
    if (s.flaps < best.flaps || (s.flaps === best.flaps && s.minM > best.minM)) {
      best = s;
    }
  }

  const actions = [];
  let curIdx = best.idx;
  for (let t = totalTicks - 1; t >= 0; t--) {
    if (parentFlapArr[t][curIdx] === 1) {
      actions.push({ tick: t, action: "flap" });
    }
    curIdx = parentIdxArr[t][curIdx];
  }
  actions.reverse();

  return {
    actions,
    search: {
      policy: "exact_physics_forward_dp_minflap_maxmargin",
      y_bin_px: yBinPx,
      min_flap_gap_ticks: minFlapGap,
      search_ms: Date.now() - t0,
      peak_frontier: peakFrontier,
    },
  };
}

function buildSubmission({ seed, mode, agentId, replay, searchMeta }) {
  const verifiedAt = new Date().toISOString();
  const suffix = `s${seed}`;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `pipes_${TARGET_PIPES}_${suffix}`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: replay.actions,
    final_score: replay.score,
    frames_or_moves: replay.ticks,
    metric_label: "pipes_cleared",
    higher_is_better: true,
    determinism_hash: replay.determinism_hash,
    agent_id: agentId,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes: `${UPSTREAM_REPO} (${COMMIT_SHA}) ${mode} run, target=${TARGET_PIPES} pipes, flaps=${replay.flaps}, deaths=${replay.deaths}, cadence_valid=${replay.cadence_valid}`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: "MIT",
      mode,
      target_pipes: TARGET_PIPES,
      pipes_cleared: replay.pipes_cleared,
      cleared_target: replay.cleared_target,
      alive: replay.alive,
      deaths: replay.deaths,
      death_cause: replay.death_cause,
      die_tick: replay.die_tick,
      flaps: replay.flaps,
      ticks: replay.ticks,
      duration_sec: Number((replay.ticks / TICK_RATE_HZ).toFixed(2)),
      min_clearance_px: replay.min_clearance_px,
      cadence_valid: replay.cadence_valid,
      actions_sha256: replay.actions_sha256,
      ...(searchMeta ? { search: searchMeta } : {}),
    },
  };
}

function verifyDoubleRun(seed, actions, label) {
  const r1 = replayEpisode(seed, actions, { targetPipes: TARGET_PIPES, maxTicks: MAX_TICKS });
  const r2 = replayEpisode(seed, actions, { targetPipes: TARGET_PIPES, maxTicks: MAX_TICKS });
  if (
    r1.determinism_hash !== r2.determinism_hash ||
    r1.actions_sha256 !== r2.actions_sha256 ||
    r1.score !== r2.score ||
    r1.ticks !== r2.ticks
  ) {
    throw new Error(`Double-run determinism mismatch for ${label} seed=${seed}`);
  }
  return r1;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const results = [];

for (const seed of SEEDS) {
  // 1. Baseline
  const baseActions = solveBaseline(seed, TARGET_PIPES, MAX_TICKS);
  const baseReplay = verifyDoubleRun(seed, baseActions, "baseline");
  const baseSub = buildSubmission({
    seed,
    mode: "baseline",
    agentId: "speedy_bird_baseline_reactive_v1",
    replay: baseReplay,
  });
  const baseFile = `${GAME_ID}_baseline_s${seed}.json`;
  fs.writeFileSync(path.join(OUT_DIR, baseFile), JSON.stringify(baseSub, null, 2) + "\n");
  console.log(
    `[baseline s${seed}] pipes=${baseReplay.score}/${TARGET_PIPES} deaths=${baseReplay.deaths} flaps=${baseReplay.flaps} ticks=${baseReplay.ticks} minM=${baseReplay.min_clearance_px}px hash=${baseReplay.determinism_hash.slice(0, 19)}`
  );

  // 2. TAS DP min-flap precision solver
  const tas = solveTasMinFlap(seed, TARGET_PIPES, MAX_TICKS, { yBinPx: 2, minFlapGap: 3 });
  const tasReplay = verifyDoubleRun(seed, tas.actions, "tas");
  const tasSub = buildSubmission({
    seed,
    mode: "tas",
    agentId: "speedy_bird_tas_v1_minflap",
    replay: tasReplay,
    searchMeta: tas.search,
  });
  const tasFile = `${GAME_ID}_tas_s${seed}.json`;
  fs.writeFileSync(path.join(OUT_DIR, tasFile), JSON.stringify(tasSub, null, 2) + "\n");
  console.log(
    `[tas      s${seed}] pipes=${tasReplay.score}/${TARGET_PIPES} deaths=${tasReplay.deaths} flaps=${tasReplay.flaps} ticks=${tasReplay.ticks} minM=${tasReplay.min_clearance_px}px search=${tas.search.search_ms}ms peak=${tas.search.peak_frontier} hash=${tasReplay.determinism_hash.slice(0, 19)}`
  );

  results.push({
    seed,
    baseline: {
      file: baseFile,
      pipes: baseReplay.score,
      deaths: baseReplay.deaths,
      death_cause: baseReplay.death_cause,
      flaps: baseReplay.flaps,
      ticks: baseReplay.ticks,
      min_clearance_px: baseReplay.min_clearance_px,
      cadence_valid: baseReplay.cadence_valid,
      determinism_hash: baseReplay.determinism_hash,
      actions_sha256: baseReplay.actions_sha256,
    },
    tas: {
      file: tasFile,
      pipes: tasReplay.score,
      deaths: tasReplay.deaths,
      death_cause: tasReplay.death_cause,
      flaps: tasReplay.flaps,
      ticks: tasReplay.ticks,
      min_clearance_px: tasReplay.min_clearance_px,
      cadence_valid: tasReplay.cadence_valid,
      determinism_hash: tasReplay.determinism_hash,
      actions_sha256: tasReplay.actions_sha256,
      search: tas.search,
    },
  });
}

fs.writeFileSync(
  SUMMARY_OUT,
  JSON.stringify(
    {
      game_id: GAME_ID,
      upstream_repo: UPSTREAM_REPO,
      commit_sha: COMMIT_SHA,
      target_pipes: TARGET_PIPES,
      results,
    },
    null,
    2
  ) + "\n"
);
console.log("Saved summary to", SUMMARY_OUT);
