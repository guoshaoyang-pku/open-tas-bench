import fs from "node:fs";
import path from "node:path";
import {
  EXAMPLES,
  loadExample,
  parseSegments,
  segmentsToFrameActions,
  segmentsToInputString,
  runFrameActions,
  buildAndVerifyReplay,
  cloneSceneWithSeed,
  World,
  core,
} from "./adapter.mjs";

const RUNS_DIR = process.env.RUNS_DIR || "/tmp/open-tas-bench/submissions/runs";
const SUMMARY_PATH = path.join(path.dirname(new URL(import.meta.url).pathname), "summary.json");

function cloneSegs(segs) {
  return segs.map((s) => ({ keys: [...s.keys], frames: s.frames }));
}

function mergeAdjacent(segs) {
  const out = [];
  for (const s of segs) {
    if (s.frames <= 0) continue;
    const keyStr = [...s.keys].sort().join("+");
    if (out.length && [...out[out.length - 1].keys].sort().join("+") === keyStr) {
      out[out.length - 1].frames += s.frames;
    } else {
      out.push({ keys: [...s.keys].sort(), frames: s.frames });
    }
  }
  return out;
}

function evalSegments(game, seed, example, segs) {
  const actions = segmentsToFrameActions(segs, example.maxFrames);
  const res = runFrameActions(game, seed, actions, { stopOnWin: true, maxFrames: example.maxFrames });
  const ok = res.snap.won === true && res.snap.deaths === 0 && res.snap.score >= example.minScore;
  return { ok, wonFrame: res.wonFrame, snap: res.snap, actions };
}

function optimizeSegments(game, seed, example, initialSegs, { maxPasses = 5, verbose = true } = {}) {
  let segs = mergeAdjacent(cloneSegs(initialSegs));
  let best = evalSegments(game, seed, example, segs);
  if (!best.ok) {
    throw new Error(`Initial segments do not solve ${example.name} (seed=${seed}): ${JSON.stringify(best.snap)}`);
  }
  let evals = 1;
  const startFrame = best.wonFrame;

  // Trim trailing frames beyond winFrame
  let acc = 0;
  const trimmed = [];
  for (const s of segs) {
    if (acc >= best.wonFrame) break;
    const take = Math.min(s.frames, best.wonFrame - acc);
    trimmed.push({ keys: [...s.keys], frames: take });
    acc += take;
  }
  segs = mergeAdjacent(trimmed);

  function tryCandidate(cand) {
    const merged = mergeAdjacent(cand);
    evals++;
    const res = evalSegments(game, seed, example, merged);
    if (res.ok && res.wonFrame < best.wonFrame) {
      segs = merged;
      best = res;
      // Re-trim trailing frames immediately
      let a = 0;
      const t = [];
      for (const s of segs) {
        if (a >= best.wonFrame) break;
        const take = Math.min(s.frames, best.wonFrame - a);
        t.push({ keys: [...s.keys], frames: take });
        a += take;
      }
      segs = mergeAdjacent(t);
      return true;
    }
    return false;
  }

  for (let pass = 0; pass < maxPasses; pass++) {
    let improvedThisPass = false;

    // 1. Greedy delete redundant segments
    for (let i = segs.length - 1; i >= 0; i--) {
      if (segs.length <= 1) break;
      const cand = cloneSegs(segs);
      cand.splice(i, 1);
      if (tryCandidate(cand)) {
        improvedThisPass = true;
        i = Math.min(i, segs.length);
      }
    }

    // 2. Shrink each segment duration using decreasing step sizes (binary-like)
    for (let i = 0; i < segs.length; i++) {
      for (const step of [32, 16, 8, 4, 2, 1]) {
        while (segs[i] && segs[i].frames > step) {
          const cand = cloneSegs(segs);
          cand[i].frames -= step;
          if (tryCandidate(cand)) {
            improvedThisPass = true;
          } else {
            break;
          }
        }
      }
      // Also try setting wait segment to 0 if small
      if (segs[i] && segs[i].keys.length === 0) {
        const cand = cloneSegs(segs);
        cand.splice(i, 1);
        if (tryCandidate(cand)) {
          improvedThisPass = true;
          i--;
        }
      }
    }

    // 3. Convert wait segments (or portions) into directional movement
    for (let i = 0; i < segs.length; i++) {
      if (segs[i] && segs[i].keys.length === 0) {
        for (const dir of example.primaryDirs) {
          const cand = cloneSegs(segs);
          cand[i].keys = [dir];
          if (tryCandidate(cand)) {
            improvedThisPass = true;
            break;
          }
        }
      }
    }

    // 4. Trim jump hold duration on dir+jump segments (convert tail of jump hold to just dir)
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (!s || !s.keys.includes("jump") || s.frames <= 4) continue;
      const noJump = s.keys.filter((k) => k !== "jump");
      for (const keep of [1, 2, 4, 8, Math.floor(s.frames / 2)]) {
        if (keep >= s.frames) continue;
        const cand = cloneSegs(segs);
        cand.splice(i, 1, { keys: [...s.keys], frames: keep }, { keys: noJump, frames: s.frames - keep });
        if (tryCandidate(cand)) {
          improvedThisPass = true;
          break;
        }
      }
    }

    // 5. Shift boundary between adjacent segments (earlier jump / earlier turn)
    for (let i = 0; i < segs.length - 1; i++) {
      for (const delta of [16, 8, 4, 2, 1, -1, -2, -4, -8, -16]) {
        const a = segs[i].frames - delta;
        const b = segs[i + 1].frames + delta;
        if (a < 1 || b < 1) continue;
        const cand = cloneSegs(segs);
        cand[i].frames = a;
        cand[i + 1].frames = b;
        // Shrink tail segment after shifting boundary
        if (tryCandidate(cand)) {
          improvedThisPass = true;
          break;
        }
        // Check if shifting boundary allows shrinking a subsequent wait
        const nextWait = cand.findIndex((s, idx) => idx > i && s.keys.length === 0 && s.frames > 2);
        if (nextWait !== -1) {
          for (const shave of [8, 4, 2, 1]) {
            if (cand[nextWait].frames <= shave) continue;
            const cand2 = cloneSegs(cand);
            cand2[nextWait].frames -= shave;
            if (tryCandidate(cand2)) {
              improvedThisPass = true;
              break;
            }
          }
        }
      }
    }

    if (verbose) {
      console.log(`  [${example.name} s=${seed}] pass ${pass + 1}: ${best.wonFrame}f (evals=${evals}, segs=${segs.length})`);
    }
    if (!improvedThisPass) break;
  }

  return {
    segs,
    best,
    evals,
    startFrame,
    compact: segmentsToInputString(segs),
  };
}

function tryBuiltinSolve(game, seed, example, budgetMs = 8000) {
  if (typeof core.solve !== "function") return null;
  const seededScene = cloneSceneWithSeed(game.scene, seed);
  const world = new World(seededScene, { scripts: game.scripts });
  const deadlineAt = Date.now() + budgetMs;
  try {
    const res = core.solve(world, {
      budget: 200_000,
      deadline: () => Date.now() > deadlineAt,
      maxSeconds: Math.ceil(example.maxFrames / 60),
      allowDeaths: false,
      seed,
      windows: false,
      quick: false,
    });
    if (res && res.solved && res.inputs) {
      return res;
    }
  } catch (err) {
    console.warn(`  [${example.name} s=${seed}] built-in solve skipped: ${err.message}`);
  }
  return null;
}

async function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const summary = {
    repo: "ersingvn/ludra",
    commit_sha: "2787bb9a",
    license: "MIT",
    generated_at: new Date().toISOString(),
    runs: [],
  };

  for (const example of EXAMPLES) {
    console.log(`\n=== ${example.name} (${example.dimensions}D) ===`);
    const game = await loadExample(example.name);

    for (const seed of example.seeds) {
      // 1. Baseline
      const baseSegs = parseSegments(example.baselineInputs);
      const baseActions = segmentsToFrameActions(baseSegs, example.maxFrames);
      const baseReplay = buildAndVerifyReplay({
        game,
        example,
        solverId: "baseline",
        seed,
        actions: baseActions,
        notes: `Authored baseline input sequence from examples/${example.name}/tests/gameplay.test.json (trimmed at win frame).`,
      });
      const baseFile = `ext_js_ludra_${example.slug}_baseline_s${seed}.json`;
      fs.writeFileSync(path.join(RUNS_DIR, baseFile), JSON.stringify(baseReplay, null, 2));
      console.log(
        `  baseline s=${seed}: ${baseReplay.frames_or_moves}f (${(baseReplay.frames_or_moves / 60).toFixed(2)}s), score=${baseReplay.extra.game_score}, deaths=${baseReplay.extra.deaths}, hash=${baseReplay.determinism_hash.slice(0, 18)}...`
      );

      // 2. TAS optimization: start from baseline segments
      let bestOpt = optimizeSegments(game, seed, example, baseSegs, { maxPasses: 4 });
      let bestSource = "baseline+coord_descent";

      // Also check known upstream ludra-solve route (e.g. key-quest)
      if (example.knownHintInputs) {
        try {
          const hintSegs = parseSegments(example.knownHintInputs);
          const hintOpt = optimizeSegments(game, seed, example, hintSegs, { maxPasses: 4 });
          if (hintOpt.best.wonFrame < bestOpt.best.wonFrame) {
            bestOpt = hintOpt;
            bestSource = "upstream_ludra_solve+coord_descent";
          }
        } catch (err) {
          console.warn(`  [${example.name} s=${seed}] hint route failed: ${err.message}`);
        }
      }

      // Run built-in Go-Explore/beam solver briefly on 2D levels to see if it finds an even faster route
      if (example.dimensions === 2 && !example.knownHintInputs) {
        const solved = tryBuiltinSolve(game, seed, example, 6000);
        if (solved) {
          try {
            const sSegs = parseSegments(solved.inputs);
            const sOpt = optimizeSegments(game, seed, example, sSegs, { maxPasses: 3, verbose: false });
            if (sOpt.best.wonFrame < bestOpt.best.wonFrame) {
              bestOpt = sOpt;
              bestSource = `ludra_solve_${solved.strategy || "explore"}+coord_descent`;
            }
          } catch {}
        }
      }

      const tasReplay = buildAndVerifyReplay({
        game,
        example,
        solverId: "tas",
        seed,
        actions: bestOpt.best.actions,
        notes: `TAS frame-optimized (${bestSource}): ${baseReplay.frames_or_moves}f -> ${bestOpt.best.wonFrame}f (${baseReplay.frames_or_moves - bestOpt.best.wonFrame}f faster).`,
        extra: {
          optimizer: bestSource,
          baseline_frames: baseReplay.frames_or_moves,
          frames_saved: baseReplay.frames_or_moves - bestOpt.best.wonFrame,
          speedup_pct: Number((((baseReplay.frames_or_moves - bestOpt.best.wonFrame) / baseReplay.frames_or_moves) * 100).toFixed(2)),
          optimizer_evals: bestOpt.evals,
        },
      });
      const tasFile = `ext_js_ludra_${example.slug}_tas_s${seed}.json`;
      fs.writeFileSync(path.join(RUNS_DIR, tasFile), JSON.stringify(tasReplay, null, 2));
      console.log(
        `  TAS      s=${seed}: ${tasReplay.frames_or_moves}f (${(tasReplay.frames_or_moves / 60).toFixed(2)}s), saved=${tasReplay.extra.frames_saved}f (-${tasReplay.extra.speedup_pct}%), score=${tasReplay.extra.game_score}, deaths=${tasReplay.extra.deaths}, hash=${tasReplay.determinism_hash.slice(0, 18)}...`
      );

      summary.runs.push({
        example: example.name,
        dimensions: example.dimensions,
        seed,
        baseline_file: `submissions/runs/${baseFile}`,
        baseline_frames: baseReplay.frames_or_moves,
        baseline_score: baseReplay.extra.game_score,
        baseline_deaths: baseReplay.extra.deaths,
        baseline_hash: baseReplay.determinism_hash,
        baseline_actions_sha256: baseReplay.actions_sha256,
        tas_file: `submissions/runs/${tasFile}`,
        tas_frames: tasReplay.frames_or_moves,
        tas_score: tasReplay.extra.game_score,
        tas_deaths: tasReplay.extra.deaths,
        tas_hash: tasReplay.determinism_hash,
        tas_actions_sha256: tasReplay.actions_sha256,
        frames_saved: tasReplay.extra.frames_saved,
        speedup_pct: tasReplay.extra.speedup_pct,
        optimizer: bestSource,
        verified_double_run: true,
      });
    }
  }

  fs.writeFileSync(SUMMARY_PATH, JSON.stringify(summary, null, 2));
  console.log(`\nSaved summary to ${SUMMARY_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
