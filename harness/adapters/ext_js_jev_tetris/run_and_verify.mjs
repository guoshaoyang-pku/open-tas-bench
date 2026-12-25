// Runs baseline vs high-score & fast 40-line Sprint 2-ply beam TAS solvers
// on seeds 42 and 99, double-run SHA-256 verifies determinism, and emits
// schema v1.0 replay JSONs.
import fs from "node:fs";
import path from "node:path";
import {
  JevTetrisAdapter,
  UPSTREAM_REPO,
  UPSTREAM_SHA,
  UPSTREAM_LICENSE,
  TICK_RATE_HZ,
} from "./adapter.mjs";
import {
  runBaselineNoop,
  runBaselineGreedyDrop,
  runBeam2Sprint40,
  runBeam2HighScore,
} from "./solver.mjs";

const OUT_DIR = "/tmp/open-tas-jev-tetris/out";
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const MAX_TICKS = 6000;

const RUNNERS = [
  {
    id: "baseline_noop",
    tier: "baseline",
    mode: "marathon",
    targetLines: 0,
    metricLabel: "score",
    higherIsBetter: true,
    fn: (s) => runBaselineNoop(s, { mode: "marathon", targetLines: 0 }, MAX_TICKS),
  },
  {
    id: "baseline_greedy_drop",
    tier: "baseline",
    mode: "marathon",
    targetLines: 0,
    metricLabel: "score",
    higherIsBetter: true,
    fn: (s) => runBaselineGreedyDrop(s, { mode: "marathon", targetLines: 0 }, MAX_TICKS),
  },
  {
    id: "tas_sprint40_beam2",
    tier: "tas",
    mode: "sprint40",
    targetLines: 40,
    metricLabel: "ticks",
    higherIsBetter: false,
    fn: (s) => runBeam2Sprint40(s, MAX_TICKS, 10),
  },
  {
    id: "tas_highscore_beam2",
    tier: "tas",
    mode: "marathon",
    targetLines: 0,
    metricLabel: "score",
    higherIsBetter: true,
    fn: (s) => runBeam2HighScore(s, MAX_TICKS, 12),
  },
];

const results = [];

for (const seed of SEEDS) {
  for (const r of RUNNERS) {
    const t0 = Date.now();
    const run1 = r.fn(seed);
    const replay2 = JevTetrisAdapter.replay(run1.actions, seed, {
      mode: r.mode,
      targetLines: r.targetLines,
    });

    const hashMatch = run1.summary.hash === replay2.summary.hash;
    const scoreMatch = run1.summary.score === replay2.summary.score;
    const linesMatch = run1.summary.lines === replay2.summary.lines;
    const verified = hashMatch && scoreMatch && linesMatch;
    const elapsedMs = Date.now() - t0;

    const s = run1.summary;
    const levelLabel = `${r.mode}_s${seed}`;
    const filename = `ext_js_jev_tetris_${r.id}_s${seed}.json`;
    const finalMetric = r.metricLabel === "ticks" ? s.tick : s.score;

    const record = {
      schema_version: "1.0",
      game_id: "ext_js_jev_tetris",
      commit_sha: UPSTREAM_SHA,
      level_id: levelLabel,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: run1.actions,
      final_score: finalMetric,
      frames_or_moves: s.tick,
      metric_label: r.metricLabel,
      higher_is_better: r.higherIsBetter,
      determinism_hash: s.hash,
      agent_id: r.id,
      verified_at: new Date().toISOString(),
      verified_double_run: verified,
      notes: `${r.id} on pinebit/jev-tetris (${r.mode}, seed=${seed}): lines=${s.lines}, score=${s.score}, pieces=${s.pieces}, ticks=${s.tick}, time_s=${s.time_s}, level=${s.level}, singles=${s.singles}, doubles=${s.doubles}, triples=${s.triples}, tetrises=${s.tetrises}, top_outs=${s.top_outs}, cleared=${s.cleared}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
        agent_tier: r.tier,
        mode: r.mode,
        target_lines: r.targetLines,
        max_ticks: MAX_TICKS,
        lines: s.lines,
        score: s.score,
        pieces: s.pieces,
        level: s.level,
        singles: s.singles,
        doubles: s.doubles,
        triples: s.triples,
        tetrises: s.tetrises,
        top_outs: s.top_outs,
        cleared: s.cleared,
        game_over: s.game_over,
        time_s: s.time_s,
        double_run_hash_match: hashMatch,
        double_run_hash_2: replay2.summary.hash,
        elapsed_ms: elapsedMs,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(record));
    results.push({
      file: filename,
      agent_id: r.id,
      tier: r.tier,
      mode: r.mode,
      seed,
      lines: s.lines,
      score: s.score,
      pieces: s.pieces,
      level: s.level,
      singles: s.singles,
      doubles: s.doubles,
      triples: s.triples,
      tetrises: s.tetrises,
      top_outs: s.top_outs,
      cleared: s.cleared,
      ticks: s.tick,
      time_s: s.time_s,
      hash: s.hash,
      verified_double_run: verified,
      elapsed_ms: elapsedMs,
    });

    console.log(
      `[s${seed}] ${r.id.padEnd(22)} lines=${String(s.lines).padStart(3)} score=${String(s.score).padStart(7)} pieces=${String(s.pieces).padStart(4)} ticks=${String(s.tick).padStart(5)} 4L=${String(s.tetrises).padStart(2)} topout=${s.top_outs} clr=${s.cleared ? "Y" : "N"} det=${verified ? "OK" : "FAIL"} (${elapsedMs}ms) ${s.hash.slice(0, 16)}`
    );
  }
}

fs.writeFileSync(
  path.join(OUT_DIR, "summary.json"),
  JSON.stringify(
    {
      game_id: "ext_js_jev_tetris",
      upstream_repo: UPSTREAM_REPO,
      upstream_sha: UPSTREAM_SHA,
      upstream_license: UPSTREAM_LICENSE,
      tick_rate_hz: TICK_RATE_HZ,
      max_ticks: MAX_TICKS,
      seeds: SEEDS,
      generated_at: new Date().toISOString(),
      results,
    },
    null,
    2
  )
);
