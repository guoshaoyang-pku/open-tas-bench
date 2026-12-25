// Runs TAS v3 solver on seed42 and seed99, verifies double-run SHA-256 determinism,
// and writes canonical open-tas-bench submission JSONs (strictly new *_v3* filenames).
import fs from 'node:fs';
import path from 'node:path';
import {
  GAME_ID, UPSTREAM_REPO, UPSTREAM_COMMIT, UPSTREAM_LICENSE, LEVEL_ID, TICK_RATE_HZ,
  verifyDoubleRun, hashState,
} from './adapter.mjs';
import { runTasV3 } from './solver_v3.mjs';

const outDir = process.argv[2] || '/tmp/open-tas-build-dead-signal-zombies/runs_v3';
fs.mkdirSync(outDir, { recursive: true });

const configs = [
  {
    name: 'tas_v3_seed42',
    tier: 'tas',
    seed: 42,
    agentId: 'tas_v3_tier2_runner_kite',
    opts: {
      lzKiteOnly: true,
      engageRangeGo: 16,
      kiteSprintDist: 6.5,
      burstMod: 8,
      burstOn: 4,
      fireErrMid: 0.032,
      fireErrFar: 0.018,
      defEscapeDist: 5.0,
      defEscapeCount: 4,
      defEscapeTimer: 55,
      defMaxFightCount: 3,
    },
    notes: 'TAS v3: west/medium crate farm -> Tier I rifle ($2500) -> WARDEN-9 hunt with runner-interrupt travel & freight resupply -> Tier II rifle ($5000, 2.5x dmg). Honest death before transmitter defense.',
  },
  {
    name: 'tas_v3_seed99',
    tier: 'tas',
    seed: 99,
    agentId: 'tas_v3_tier2_runner_kite',
    opts: {
      lzKiteOnly: true,
      engageRangeGo: 26,
      kiteSprintDist: 6.5,
      burstMod: 6,
      burstOn: 4,
      fireErrMid: 0.038,
      fireErrFar: 0.022,
      defEscapeDist: 5.0,
      defEscapeCount: 4,
      defEscapeTimer: 55,
      defMaxFightCount: 3,
    },
    notes: 'TAS v3: west/medium crate farm -> Tier I rifle ($2500) -> WARDEN-9 hunt with runner-interrupt travel & freight resupply -> Tier II rifle ($5000, 2.5x dmg). Honest death before transmitter defense.',
  },
];

const now = new Date().toISOString();
const results = [];

for (const cfg of configs) {
  const t0 = process.hrtime.bigint();
  const { actions, summary: solverSummary } = runTasV3(cfg.seed, cfg.opts);
  const elapsedMs = Number((process.hrtime.bigint() - t0) / 1000000n);
  const expectedHash = hashState(solverSummary);
  const v = verifyDoubleRun(cfg.seed, actions, expectedHash);
  if (!v.ok) {
    console.error(`DOUBLE-RUN MISMATCH for ${cfg.name}!`, { hashMatch: v.hashMatch, actionsMatch: v.actionsMatch });
    process.exit(1);
  }
  const s = v.run1.summary;
  const record = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: UPSTREAM_COMMIT,
    level_id: LEVEL_ID,
    rng_seed: cfg.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: v.run1.score,
    frames_or_moves: s.ticks,
    metric_label: 'score',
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
      solver_version: 'v3',
      solved: s.outcome === 'victory',
      victory: s.outcome === 'victory',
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
  const outPath = path.join(outDir, `${GAME_ID}_${cfg.name}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record));
  console.log(
    `[${cfg.name}] ok=${v.ok} outcome=${s.outcome} score=${record.final_score} T${s.rifle_tier} ticks=${s.ticks} (${s.sim_time}s) ` +
    `kills=${s.kills} hs=${s.headshots} crates=${s.crates_looted} salvage=${s.salvage_earned} contracts=${s.contracts_done}/2 ` +
    `plates=${s.plates_used} acc=${s.hits}/${s.shots} def=${s.defense_status}(${s.defense_progress}) hunt=${s.hunt_status} ` +
    `ex=${s.extraction_state} wall=${elapsedMs}ms hash=${record.determinism_hash}`
  );
  results.push({ name: cfg.name, seed: cfg.seed, score: record.final_score, summary: s, hash: record.determinism_hash, actions_sha256: v.run1.actions_sha256, file: path.basename(outPath), wall_ms: elapsedMs });
}

fs.writeFileSync(path.join(outDir, 'summary_v3.json'), JSON.stringify({ game_id: GAME_ID, commit_sha: UPSTREAM_COMMIT, verified_at: now, results }, null, 2));
console.log(`Wrote ${results.length} verified v3 runs to ${outDir}`);
