import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GAME_ID,
  COMMIT_SHA,
  UPSTREAM_REPO,
  LICENSE,
  createDataLoader,
  replayRun,
} from "./adapter.mjs";
import { runTasV2 } from "./solver_v2.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = process.env.SPIRES_OUT_DIR || path.join(here, "../out_runs_v2");
await mkdir(OUT_DIR, { recursive: true });

export const SCENARIOS = [
  { level_id: "warrior-h0-s42", classId: "warrior", heroic: 0, seed: "soaz-w-42", rng_seed: 42 },
  { level_id: "mage-h0-s1337", classId: "mage", heroic: 0, seed: "soaz-m-1337", rng_seed: 1337 },
  { level_id: "hunter-h0-s7", classId: "hunter", heroic: 0, seed: "soaz-h-7", rng_seed: 7 },
  { level_id: "rogue-h0-s99", classId: "rogue", heroic: 0, seed: "soaz-r-99", rng_seed: 99 },
  { level_id: "paladin-h1-s2026", classId: "paladin", heroic: 1, seed: "soaz-p-2026", rng_seed: 2026 },
  { level_id: "warrior-h2-s314", classId: "warrior", heroic: 2, seed: "soaz-w-314", rng_seed: 314 },
];

const summaryV2Path = path.join(here, "summary_v2.json");
const prevSummary = JSON.parse(await readFile(summaryV2Path, "utf8"));
const BEST_CONFIGS = prevSummary.best_configs || {};

const results = [];
let allVerified = true;

for (const sc of SCENARIOS) {
  const cfg = BEST_CONFIGS[sc.level_id] || { id: "default_v2" };
  const t0 = performance.now();
  const d1 = await createDataLoader();
  const res = await runTasV2(d1, sc, cfg);
  const elapsedSec = +((performance.now() - t0) / 1000).toFixed(4);

  const d2 = await createDataLoader();
  const rep = await replayRun(d2, sc, res.actions);
  const match =
    rep.determinism_hash === res.determinism_hash &&
    rep.actions_sha256 === res.actions_sha256 &&
    rep.state_sha256 === res.state_sha256 &&
    rep.score === res.score &&
    rep.stateObj.solved === res.stateObj.solved;

  if (!match) {
    allVerified = false;
    console.error(`MISMATCH on ${res.agent_id} ${sc.level_id}!`);
  }

  const st = res.stateObj.stats;
  const filename = `${GAME_ID}_${res.agent_id}_${sc.level_id}.json`;
  const bossPick = (res.actions.find((a) => a.t === "boss") || {}).id || null;
  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: sc.level_id,
    rng_seed: sc.rng_seed,
    tick_rate_hz: 1,
    actions: res.actions,
    final_score: res.score,
    frames_or_moves: res.actions.length,
    metric_label: "Run Score (victory+act+floors+kills+hp)",
    higher_is_better: true,
    determinism_hash: res.determinism_hash,
    agent_id: res.agent_id,
    verified_at: new Date().toISOString(),
    verified_double_run: match,
    notes: `v2 TAS beam+retry+portfolio (${cfg.id}, boss=${bossPick}). Upstream ${UPSTREAM_REPO} (${LICENSE}, ${COMMIT_SHA.slice(0, 10)}). class=${sc.classId}, heroic=${sc.heroic}, seed=${sc.seed}, result=${res.stateObj.result}, act=${res.stateObj.act}/6, floors=${st.floors}, elites=${st.elites}, bosses=${st.bosses}, kills=${st.kills}, hp=${res.stateObj.hp}/${res.stateObj.maxHp}, turns=${st.turns}, zone=${res.stateObj.zoneId}. Formula: victory*10000 + act*1000 + floors*25 + elites*80 + bosses*150 + kills*15 + hp*2 + (victory ? max(0,500-turns) : 0).`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      agent_tier: "tas",
      solver_version: "v2",
      profile_id: cfg.id,
      profile_cfg: cfg,
      boss_chosen: bossPick,
      prng: "mulberry32",
      shim_notes: "Patched Math.random with seeded mulberry32 stream and Date.now with fixed epoch 1704067200000ms (2024-01-01T00:00:00Z).",
      actions_sha256: res.actions_sha256,
      state_sha256: res.state_sha256,
      replay_verified: match,
      solved: res.stateObj.solved,
      result: res.stateObj.result,
      class_id: sc.classId,
      heroic: sc.heroic,
      seed_string: sc.seed,
      act: res.stateObj.act,
      zone_id: res.stateObj.zoneId,
      zones_visited: res.stateObj.zonesVisited,
      hp: res.stateObj.hp,
      max_hp: res.stateObj.maxHp,
      gold: res.stateObj.gold,
      deck_size: res.stateObj.deckSize,
      relics_count: res.stateObj.relics.length,
      worn_gear_count: res.stateObj.wornGearCount,
      floors: st.floors,
      fights: st.fights,
      elites: st.elites,
      bosses: st.bosses,
      kills: st.kills,
      damage_taken: st.damageTaken,
      turns: st.turns,
      zero_energy_turns: st.zeroEnergyTurns,
      elapsed_sec: elapsedSec,
    },
  };
  await writeFile(path.join(OUT_DIR, filename), JSON.stringify(record) + "\n", "utf8");
  results.push({
    filename,
    level_id: sc.level_id,
    class_id: sc.classId,
    heroic: sc.heroic,
    agent_id: res.agent_id,
    tier: "tas",
    profile_id: cfg.id,
    boss_chosen: bossPick,
    result: res.stateObj.result,
    solved: res.stateObj.solved,
    score: res.score,
    act: res.stateObj.act,
    floors: st.floors,
    elites: st.elites,
    bosses: st.bosses,
    kills: st.kills,
    hp: `${res.stateObj.hp}/${res.stateObj.maxHp}`,
    deck_size: res.stateObj.deckSize,
    turns: st.turns,
    moves: res.actions.length,
    verified_double_run: match,
    determinism_hash: res.determinism_hash,
    actions_sha256: res.actions_sha256,
    state_sha256: res.state_sha256,
    elapsed_sec: elapsedSec,
  });
  console.log(
    `v2 ${sc.level_id.padEnd(18)} res=${res.stateObj.result.padEnd(8)} score=${String(res.score).padStart(5)} act=${res.stateObj.act} fl=${String(st.floors).padStart(2)} hp=${String(res.stateObj.hp).padStart(3)}/${res.stateObj.maxHp} deck=${res.stateObj.deckSize} turns=${st.turns} det=${match} t=${elapsedSec}s`
  );
}

const summary = {
  game_id: GAME_ID,
  solver_version: "v2",
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  license: LICENSE,
  generated_at: new Date().toISOString(),
  all_verified_double_run: allVerified,
  scenarios: SCENARIOS,
  best_configs: BEST_CONFIGS,
  runs: results,
};
await writeFile(path.join(OUT_DIR, "summary_v2.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(`\nALL_VERIFIED=${allVerified} TOTAL_RUNS=${results.length}`);
if (!allVerified) process.exit(1);
