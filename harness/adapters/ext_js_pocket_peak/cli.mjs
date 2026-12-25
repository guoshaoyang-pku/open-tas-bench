import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  GAME_ID,
  LEVEL_ID,
  TICK_RATE_HZ,
  computeDeterminismHash,
  hashActions,
  runReplay,
  stateSummary,
} from "./adapter.mjs";
import {
  solveAllRoutes,
  solveBaselineNoop,
  solveBaselineWalk,
} from "./solver.mjs";

function verifyDoubleRun(actions) {
  const s1 = runReplay(actions);
  const s2 = runReplay(actions);
  const h1 = computeDeterminismHash(s1, actions);
  const h2 = computeDeterminismHash(s2, actions);
  const ah = hashActions(actions);
  const ok = h1 === h2 && s1.tick === s2.tick && s1.mode === s2.mode;
  return {
    verified: ok,
    determinism_hash: h1,
    determinism_hash_run2: h2,
    actions_sha256: ah,
    summary: stateSummary(s1),
  };
}

function makeReplayRecord({ actions, agentId, notes, levelId = LEVEL_ID, extraMeta = {} }) {
  const v = verifyDoubleRun(actions);
  if (!v.verified) {
    throw new Error(`Double-run determinism FAILED for ${agentId}: ${v.determinism_hash} vs ${v.determinism_hash_run2}`);
  }
  const sum = v.summary;
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: 0,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: sum.won ? sum.ticks : 999999,
    frames_or_moves: sum.ticks,
    metric_label: "ticks_to_summit_win",
    higher_is_better: false,
    determinism_hash: v.determinism_hash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes,
    extra: {
      actions_sha256: v.actions_sha256,
      ...sum,
      ...extraMeta,
    },
  };
}

const args = process.argv.slice(2);
const modeIdx = args.indexOf("--mode");
const mode = modeIdx >= 0 ? args[modeIdx + 1] : "run";

if (mode === "verify") {
  const inIdx = args.indexOf("--input");
  if (inIdx < 0 || !args[inIdx + 1]) {
    console.error("Usage: node cli.mjs --mode verify --input <replay.json>");
    process.exit(1);
  }
  const filePath = args[inIdx + 1];
  const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const v = verifyDoubleRun(data.actions);
  const hashMatch = v.determinism_hash === data.determinism_hash;
  const ahMatch = !data.extra?.actions_sha256 || v.actions_sha256 === data.extra.actions_sha256;
  console.log(JSON.stringify({
    file: path.basename(filePath),
    double_run_ok: v.verified,
    stored_hash_match: hashMatch,
    actions_sha256_match: ahMatch,
    determinism_hash: v.determinism_hash,
    actions_sha256: v.actions_sha256,
    summary: v.summary,
  }, null, 2));
  if (!v.verified || !hashMatch || !ahMatch) process.exit(2);
} else {
  const outDir = args.indexOf("--out-dir") >= 0
    ? args[args.indexOf("--out-dir") + 1]
    : "/tmp/open-tas-build-pocket-peak/runs";
  fs.mkdirSync(outDir, { recursive: true });

  console.log("=== Pocket Peak 120 Hz Headless Run & Route Search ===");
  const t0 = Date.now();

  const noop = solveBaselineNoop();
  const noopRec = makeReplayRecord({
    actions: noop.actions,
    agentId: "baseline_noop",
    notes: "120-tick idle baseline (0 fragments, summit not reached).",
  });
  const noopPath = path.join(outDir, `${GAME_ID}_baseline_noop.json`);
  fs.writeFileSync(noopPath, JSON.stringify(noopRec, null, 2));
  console.log(`[noop] won=${noopRec.extra.won} ticks=${noopRec.frames_or_moves} frags=${noopRec.extra.fragments} hash=${noopRec.determinism_hash.slice(0, 18)}...`);

  const walk = solveBaselineWalk();
  let walkRec = null;
  if (walk) {
    walkRec = makeReplayRecord({
      actions: walk.actions,
      agentId: "baseline_walk_classic",
      notes: "Walk-speed (5.2 m/s, run=false) naive classic route: garden (frag0) -> step -> middle -> upper (frag2) -> home -> little-island (frag1) -> home -> step -> middle -> summit.",
      extraMeta: { route: "walk_0_2_1_summit" },
    });
    const walkPath = path.join(outDir, `${GAME_ID}_baseline_walk_classic.json`);
    fs.writeFileSync(walkPath, JSON.stringify(walkRec, null, 2));
    console.log(`[walk] won=${walkRec.extra.won} ticks=${walkRec.frames_or_moves} (${walkRec.extra.time_s}s) frags=${walkRec.extra.fragments} falls=${walkRec.extra.falls} deaths=${walkRec.extra.deaths} hits=${walkRec.extra.hits} hash=${walkRec.determinism_hash.slice(0, 18)}...`);
  } else {
    console.log("[walk] FAILED to find clearing walk route");
  }

  console.log("\nSearching all 6 fragment permutations (direct + wp + bounce)...");
  const routes = solveAllRoutes({ beamWidth: 48, macroTicks: 8, maxSteps: 130 });
  for (const r of routes) {
    console.log(`  route=${r.name.padEnd(14)} ticks=${String(r.state.tick).padStart(4)} (${(r.state.elapsed).toFixed(3)}s) falls=${r.state.falls} deaths=${r.state.deaths} hits=${r.state.hits} bounces=${r.state.bounces} stomps=${r.state.stomps} coins=${r.state.coinsCount} fragTicks=${JSON.stringify(r.state.fragmentTicks)}`);
  }

  if (routes.length > 0) {
    const best = routes[0];
    const tasRec = makeReplayRecord({
      actions: best.actions,
      agentId: `tas_beam_${best.name}`,
      notes: `120 Hz fixed-dt beam trajectory search over all 6 fragment orders (direct, waypoint, bounce). Winner: ${best.name} (order ${best.perm.join("->")}->summit), 0 falls, 0 deaths, 0 hits.`,
      extraMeta: {
        winning_route: best.name,
        fragment_order: best.perm,
        candidates_cleared: routes.length,
        all_candidates: routes.slice(0, 10).map((r) => ({
          name: r.name,
          ticks: r.state.tick,
          time_s: Number(r.state.elapsed.toFixed(6)),
          bounces: r.state.bounces,
          coins: r.state.coinsCount,
          fragment_ticks: r.state.fragmentTicks,
        })),
      },
    });
    const tasPath = path.join(outDir, `${GAME_ID}_tas_beam_fast.json`);
    fs.writeFileSync(tasPath, JSON.stringify(tasRec, null, 2));
    console.log(`\n[BEST] ${best.name}: ticks=${tasRec.frames_or_moves} (${tasRec.extra.time_s}s) hash=${tasRec.determinism_hash}`);
    if (walkRec) {
      const saved = walkRec.frames_or_moves - tasRec.frames_or_moves;
      const pct = ((saved / walkRec.frames_or_moves) * 100).toFixed(2);
      console.log(`[DELTA vs walk baseline] -${saved} ticks (-${(saved / TICK_RATE_HZ).toFixed(3)}s, -${pct}%)`);
    }
  } else {
    console.error("NO winning TAS route found!");
    process.exit(3);
  }

  console.log(`\nTotal wall time: ${((Date.now() - t0) / 1000).toFixed(2)}s`);
}
