// Runs campaign v2 zero-death MPC TAS solver on seeds 42 and 99,
// double-run SHA-256 verifies determinism, and emits schema v1.0 replay JSONs
// to ext_js_phoenix_infinity_tas_campaign_seed{42,99}.json without touching existing files.
import fs from "node:fs";
import path from "node:path";
import { PhoenixAdapter, UPSTREAM_REPO, UPSTREAM_SHA, UPSTREAM_LICENSE, TICK_RATE_HZ } from "./adapter.mjs";
import { runTasCampaignV2 } from "./solver_v2.mjs";

const OUT_DIR = "/tmp/open-tas-phoenix-infinity/out_v2";
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const MAX_TICKS = 120000;
const results = [];

for (const seed of SEEDS) {
  const t0 = Date.now();
  const adapter1 = new PhoenixAdapter();
  const run1 = runTasCampaignV2(adapter1, seed, MAX_TICKS, { horizon: 18, useBombs: true });

  // Double-run determinism verification from a completely fresh vm context
  const adapter2 = new PhoenixAdapter();
  const replay2 = adapter2.replay(run1.actions, seed, 0);

  const hashMatch = run1.hash === replay2.hash;
  const scoreMatch = run1.summary.score === replay2.summary.score;
  const verified = hashMatch && scoreMatch;
  const elapsedMs = Date.now() - t0;

  const s = run1.summary;
  const filename = `ext_js_phoenix_infinity_tas_campaign_seed${seed}.json`;
  const record = {
    schema_version: "1.0",
    game_id: "ext_js_phoenix_infinity",
    commit_sha: UPSTREAM_SHA,
    level_id: `campaign_s${seed}`,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: run1.actions,
    final_score: s.score,
    frames_or_moves: run1.actions.length,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: run1.hash,
    agent_id: "tas_campaign_v2",
    verified_at: new Date().toISOString(),
    verified_double_run: verified,
    notes: `tas_campaign_v2 on qn5530/phoenix-infinity (seed=${seed}, max_ticks=${MAX_TICKS}): state=${s.state}, level=${s.level}, levels_cleared=${s.levelsCleared}, waves_cleared=${s.wavesCleared}, era=${s.era}, hits=${s.hitsTaken}, deaths=${s.deaths}, weapon=${s.weapon}, power=${s.power}, rapid=${s.rapid}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      agent_tier: "tas",
      solver_version: "v2",
      max_ticks: MAX_TICKS,
      horizon: 18,
      final_state: s.state,
      final_era: s.era,
      final_level: s.level,
      levels_cleared: s.levelsCleared,
      waves_cleared: s.wavesCleared,
      final_wave: s.wave,
      final_weapon: s.weapon,
      final_power: s.power,
      final_rapid: s.rapid,
      final_hp: s.hp,
      final_maxhp: s.maxhp,
      final_money: s.money,
      final_graze: s.graze,
      final_bombs: s.bombs,
      hits_taken: s.hitsTaken,
      deaths: s.deaths,
      double_run_hash_match: hashMatch,
      double_run_hash_2: replay2.hash,
      elapsed_ms: elapsedMs,
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(record));
  results.push({
    file: filename,
    agent_id: "tas_campaign_v2",
    seed,
    score: s.score,
    state: s.state,
    era: s.era,
    level: s.level,
    levels_cleared: s.levelsCleared,
    waves_cleared: s.wavesCleared,
    hits_taken: s.hitsTaken,
    deaths: s.deaths,
    weapon: s.weapon,
    power: s.power,
    rapid: s.rapid,
    graze: s.graze,
    ticks: run1.actions.length,
    hash: run1.hash,
    verified_double_run: verified,
    elapsed_ms: elapsedMs,
  });

  console.log(
    `[s${seed}] tas_campaign_v2 score=${String(s.score).padStart(7)} state=${s.state.padEnd(4)} lv=${s.level} lv_clr=${s.levelsCleared} w_clr=${String(s.wavesCleared).padStart(2)} era=${s.era} hits=${s.hitsTaken} deaths=${s.deaths} wpn=${s.weapon} pw=${s.power} rp=${s.rapid} ticks=${String(run1.actions.length).padStart(6)} det=${verified ? "OK" : "FAIL"} (${elapsedMs}ms) ${run1.hash}`
  );
}

fs.writeFileSync(path.join(OUT_DIR, "summary_campaign_v2.json"), JSON.stringify({
  game_id: "ext_js_phoenix_infinity",
  upstream_repo: UPSTREAM_REPO,
  upstream_sha: UPSTREAM_SHA,
  upstream_license: UPSTREAM_LICENSE,
  tick_rate_hz: TICK_RATE_HZ,
  max_ticks: MAX_TICKS,
  seeds: SEEDS,
  generated_at: new Date().toISOString(),
  results,
}, null, 2));
