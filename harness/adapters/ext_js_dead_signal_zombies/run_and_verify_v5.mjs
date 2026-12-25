// Runs TAS v5 solver on fixed harness (enemies.animate enabled + extraction state available),
// verifies double-run SHA-256 determinism, and writes strictly new *_v5* submission JSONs.
import fs from "node:fs";
import path from "node:path";
import {
  GAME_ID, UPSTREAM_REPO, UPSTREAM_COMMIT, UPSTREAM_LICENSE, LEVEL_ID, TICK_RATE_HZ,
  verifyDoubleRun, hashState,
} from "./adapter_v5.mjs";
import { runTasV5 } from "./solver_v5.mjs";

const outDir = process.argv[2] || "/tmp/open-tas-build-dead-signal-zombies/runs_v5";
fs.mkdirSync(outDir, { recursive: true });

const configs = [
  {
    name: "tas_v5_seed42",
    tier: "tas",
    seed: 42,
    agentId: "tas_v5_fixed_harness_extract",
    opts: {
      defInnerR: 6.0,
      defOuterR: 8.2,
      defEscapeDist: 3.5,
      defEscapeCount: 8,
      defEscapeTimer: 25,
      defMaxFightCount: 8,
      lzKiteOnly: false,
      lzAvoidShootDist: 5.0,
      lzRingR: 11.0,
      engageRangeGo: 20,
      kiteSprintDist: 5.5,
      burstMod: 6,
      burstOn: 5,
      maxTicks: 54000,
    },
    notes: "TAS v5 (fixed harness): adds missing enemies.animate(dt, camX, camZ) to headless_entry_v5.ts so respawned zombies update headPos/body AABBs identically to the browser game, plus fixes solver extraction state check (available). Route: crate farm -> Tier I -> WARDEN-9 -> Tier II + freight resupply -> tight inner-ring transmitter defense -> radio -> LZ hold -> helicopter extraction (0 deaths, 0 hits received).",
  },
  {
    name: "tas_v5_seed99",
    tier: "tas",
    seed: 99,
    agentId: "tas_v5_fixed_harness_extract",
    opts: {
      defInnerR: 6.0,
      defOuterR: 8.2,
      defEscapeDist: 2.5,
      defEscapeCount: 12,
      defEscapeTimer: 15,
      defMaxFightCount: 12,
      lzKiteOnly: false,
      lzAvoidShootDist: 3.5,
      lzRingR: 11.0,
      engageRangeGo: 20,
      kiteSprintDist: 5.5,
      burstMod: 5,
      burstOn: 4,
      maxTicks: 54000,
    },
    notes: "TAS v5 (fixed harness): adds missing enemies.animate(dt, camX, camZ) to headless_entry_v5.ts so respawned zombies update headPos/body AABBs identically to the browser game, plus fixes solver extraction state check (available). Route: crate farm -> Tier I -> WARDEN-9 -> Tier II + freight resupply -> aggressive inner-ring transmitter defense -> radio -> LZ hold -> helicopter extraction (0 deaths, full HP & armor).",
  },
];

const now = new Date().toISOString();
const results = [];

for (const cfg of configs) {
  const t0 = process.hrtime.bigint();
  const { actions, summary: solverSummary } = runTasV5(cfg.seed, cfg.opts);
  const elapsedMs = Number((process.hrtime.bigint() - t0) / 1000000n);
  const expectedHash = hashState(solverSummary);
  const v = verifyDoubleRun(cfg.seed, actions, expectedHash);
  if (!v.ok) {
    console.error("DOUBLE-RUN MISMATCH for " + cfg.name, { hashMatch: v.hashMatch, actionsMatch: v.actionsMatch });
    process.exit(1);
  }
  const s = v.run1.summary;
  const record = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: LEVEL_ID,
    rng_seed: cfg.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: v.run1.score,
    frames_or_moves: s.ticks,
    metric_label: "score",
    higher_is_better: true,
    determinism_hash: v.run1.determinism_hash,
    agent_id: cfg.agentId,
    verified_at: now,
    verified_double_run: true,
    notes: cfg.notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      upstream_license: UPSTREAM_LICENSE,
      agent_tier: cfg.tier,
      solver_version: "v5",
      harness_version: "v5_enemies_animate_fixed",
      solved: s.outcome === "victory",
      is_cleared: s.outcome === "victory",
      victory: s.outcome === "victory",
      outcome: s.outcome,
      sim_time_s: s.sim_time,
      kills: s.kills,
      headshots: s.headshots,
      crates_looted: s.crates_looted,
      salvage_earned: s.salvage_earned,
      contracts_done: s.contracts_done,
      defense_status: s.defense_status,
      defense_progress: s.defense_progress,
      hunt_status: s.hunt_status,
      extraction_state: s.extraction_state,
      hp_end: s.hp,
      armor_end: s.armor,
      plates_end: s.plates,
      plates_used: s.plates_used,
      damage_taken: s.damage_taken,
      hits_received: s.hits_received,
      shots: s.shots,
      hits: s.hits,
      elite_alive: s.elite_alive,
      elite_hp_end: s.elite_hp,
      rifle_tier: s.rifle_tier,
      solve_wall_ms: elapsedMs,
      actions_sha256: v.run1.actions_sha256,
    },
  };
  const outPath = path.join(outDir, GAME_ID + "_" + cfg.name + ".json");
  fs.writeFileSync(outPath, JSON.stringify(record));
  console.log(
    "[" + cfg.name + "] ok=" + v.ok + " outcome=" + s.outcome + " score=" + record.final_score +
    " T" + s.rifle_tier + " ticks=" + s.ticks + " (" + s.sim_time + "s) kills=" + s.kills +
    " hs=" + s.headshots + " crates=" + s.crates_looted + " salvage=" + s.salvage_earned +
    " contracts=" + s.contracts_done + "/2 hp=" + s.hp + " ar=" + s.armor + " pl=" + s.plates +
    " plates_used=" + s.plates_used + " acc=" + s.hits + "/" + s.shots +
    " recv=" + s.hits_received + " dmg=" + s.damage_taken +
    " def=" + s.defense_status + "(" + s.defense_progress + ") hunt=" + s.hunt_status +
    " ex=" + s.extraction_state + " wall=" + elapsedMs + "ms hash=" + record.determinism_hash
  );
  results.push({ name: cfg.name, seed: cfg.seed, score: record.final_score, summary: s, hash: record.determinism_hash, actions_sha256: v.run1.actions_sha256, file: path.basename(outPath), wall_ms: elapsedMs });
}

fs.writeFileSync(path.join(outDir, "summary_v5.json"), JSON.stringify({ game_id: GAME_ID, commit_sha: UPSTREAM_COMMIT, harness_version: "v5_enemies_animate_fixed", verified_at: now, results }, null, 2));
console.log("Wrote " + results.length + " verified v5 runs to " + outDir);
