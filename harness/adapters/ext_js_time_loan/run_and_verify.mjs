import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID,
  LAST_FLOOR,
  TICK_RATE_HZ,
  UPSTREAM_LICENSE,
  UPSTREAM_REPO,
  UPSTREAM_SHA,
  replayActions,
  sha256Prefixed,
} from "./adapter.mjs";
import {
  runBaselineNoop,
  runBaselineStrongBot,
  runTimeDilationBeamTAS,
} from "./solver.mjs";

const OUT_DIR = process.env.OUT_DIR || "/tmp/open-tas-ext-batch25/work_adapter/out";
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const MAX_TICKS = 36000; // 300s at 120Hz (plenty for 6 floors + 2 bosses)
const VERIFIED_AT = new Date().toISOString();

const CASES = [
  { name: "baseline_noop", tier: "baseline", fn: (seed) => runBaselineNoop({ seed, maxTicks: MAX_TICKS }) },
  { name: "baseline_strong_bot", tier: "baseline", fn: (seed) => runBaselineStrongBot({ seed, maxTicks: MAX_TICKS }) },
  {
    name: "tas_time_dilation_beam",
    tier: "tas",
    fn: (seed) =>
      runTimeDilationBeamTAS({
        seed,
        maxTicks: MAX_TICKS,
        macroTicks: 6,
        horizon: 3,
        beamWidth: 8,
        maxDirs: 8,
      }),
  },
];

const summaryRuns = [];

for (const seed of SEEDS) {
  for (const c of CASES) {
    const label = `${c.name}_seed${seed}`;
    const res = c.fn(seed);
    const actionsHash = sha256Prefixed(res.actions);

    // Double-run verification via unmodified upstream rules.js
    const r1 = replayActions({ seed, actions: res.actions, maxTicks: MAX_TICKS });
    const r2 = replayActions({ seed, actions: res.actions, maxTicks: MAX_TICKS });

    const parityOk = r1.score === res.game.score && r1.ticks === res.game.tick;
    const doubleRunOk = r1.hash === r2.hash && r1.score === r2.score && r1.ticks === r2.ticks;
    if (!doubleRunOk) {
      throw new Error(`Determinism FAIL on ${label}: ${r1.hash} vs ${r2.hash}`);
    }
    if (!parityOk) {
      throw new Error(
        `Upstream parity FAIL on ${label}: solver=(score=${res.game.score}, tick=${res.game.tick}) replay=(score=${r1.score}, tick=${r1.ticks})`
      );
    }

    const replayFileName = `${GAME_ID}_${label}.json`;
    const replayPayload = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: UPSTREAM_SHA,
      level_id: `solo_giro_haupt_6floors_seed${seed}`,
      rng_seed: seed,
      tick_rate_hz: TICK_RATE_HZ,
      actions: res.actions,
      final_score: r1.score,
      frames_or_moves: r1.ticks,
      metric_label: "Score",
      higher_is_better: true,
      determinism_hash: r1.hash,
      agent_id: c.name,
      verified_at: VERIFIED_AT,
      verified_double_run: true,
      notes: `Time Loan solo run (account=giro, arena=portrait, place=haupt, seed=${seed}). ${r1.won ? "WON all 6 floors" : `Ended on floor ${r1.floor} (${r1.phase})`}, bosses=${r1.bosses}, clean_floors=${r1.cleanFloors}, hits=${r1.hitsTaken}, deaths=${r1.deaths}.`,
      extra: {
        upstream_repo: UPSTREAM_REPO,
        upstream_license: UPSTREAM_LICENSE,
        agent_tier: c.tier,
        phase: r1.phase,
        won: r1.won,
        floor_reached: r1.floor,
        floors_cleared: r1.won ? LAST_FLOOR : r1.floor - 1,
        clean_floors: r1.cleanFloors,
        bosses_killed: r1.bosses,
        rating: r1.rating,
        lives_remaining: r1.game.players[0].lives,
        hits_taken: r1.hitsTaken,
        deaths: r1.deaths,
        late_throws: r1.game.stats.late,
        boss_tennis: r1.game.stats.tennis,
        throws: r1.game.stats.throws,
        misses: r1.game.stats.misses,
        rollbacks: res.rollbacks || 0,
        actions_rle_len: res.actions.length,
        actions_sha256: actionsHash,
        upstream_parity: parityOk,
        elapsed_ms: res.elapsedMs,
        terms: r1.game.terms,
      },
    };

    const outPath = path.join(OUT_DIR, replayFileName);
    fs.writeFileSync(outPath, JSON.stringify(replayPayload));

    const entry = {
      name: label,
      seed,
      agent_id: c.name,
      agent_tier: c.tier,
      replay_file: `submissions/runs/${replayFileName}`,
      phase: r1.phase,
      won: r1.won,
      floor_reached: r1.floor,
      floors_cleared: r1.won ? LAST_FLOOR : r1.floor - 1,
      clean_floors: r1.cleanFloors,
      bosses_killed: r1.bosses,
      hits_taken: r1.hitsTaken,
      deaths: r1.deaths,
      lives_remaining: r1.game.players[0].lives,
      rating: r1.rating,
      late_throws: r1.game.stats.late,
      boss_tennis: r1.game.stats.tennis,
      score: r1.score,
      ticks: r1.ticks,
      actions_rle_len: res.actions.length,
      rollbacks: res.rollbacks || 0,
      elapsed_ms: res.elapsedMs,
      verified_double_run: doubleRunOk,
      upstream_parity: parityOk,
      actions_sha256: actionsHash,
      determinism_hash: r1.hash,
    };
    summaryRuns.push(entry);
    console.log(
      `[${label}] phase=${entry.phase} won=${entry.won} floors=${entry.floors_cleared}/6 bosses=${entry.bosses_killed}/2 score=${entry.score} hits=${entry.hits_taken} deaths=${entry.deaths} rating=${entry.rating} ticks=${entry.ticks} rle=${entry.actions_rle_len} rb=${entry.rollbacks} ${entry.elapsed_ms}ms hash=${entry.determinism_hash.slice(0, 19)}...`
    );
  }
}

const summary = {
  adapter_id: GAME_ID,
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: UPSTREAM_SHA,
  upstream_license: UPSTREAM_LICENSE,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks_budget: MAX_TICKS,
  account: "giro",
  arena: "portrait",
  place: "haupt",
  generated_at: VERIFIED_AT,
  runs: summaryRuns,
};

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2));
console.log("ALL DONE. Wrote summary.json and", summaryRuns.length, "replays.");
