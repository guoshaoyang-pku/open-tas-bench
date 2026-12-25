// Runs baseline & TAS solvers on seed42 and seed99, verifies double-run SHA-256 determinism,
// and writes canonical open-tas-bench submission JSONs.
import fs from 'node:fs';
import path from 'node:path';
import {
  GAME_ID, UPSTREAM_REPO, UPSTREAM_COMMIT, UPSTREAM_LICENSE, LEVEL_ID, TICK_RATE_HZ,
  verifyDoubleRun, hashState,
} from './adapter.mjs';
import { runBaseline, runTas } from './solver.mjs';

const outDir = process.argv[2] || '/tmp/open-tas-build-dead-signal-zombies/runs';
fs.mkdirSync(outDir, { recursive: true });

const configs = [
  { name: 'baseline_seed42', tier: 'baseline', seed: 42, agentId: 'baseline_patrol_shoot', runner: () => runBaseline(42), notes: 'Naive patrol-and-shoot baseline (no NavGrid routing, no headshots, no contracts, no plating).' },
  { name: 'baseline_seed99', tier: 'baseline', seed: 99, agentId: 'baseline_patrol_shoot', runner: () => runBaseline(99), notes: 'Naive patrol-and-shoot baseline (no NavGrid routing, no headshots, no contracts, no plating).' },
  { name: 'tas_seed42', tier: 'tas', seed: 42, agentId: 'tas_nav_headshot_extract', runner: () => runTas(42), notes: 'NavGrid flow-field routing + ADS precision aim + kiting/dodging + auto-plating + crate/buy-station resupply + contract/extraction TAS.' },
  { name: 'tas_seed99', tier: 'tas', seed: 99, agentId: 'tas_nav_headshot_extract', runner: () => runTas(99), notes: 'NavGrid flow-field routing + ADS precision aim + kiting/dodging + auto-plating + crate/buy-station resupply + contract/extraction TAS.' },
];

const results = [];
const now = new Date().toISOString();

for (const cfg of configs) {
  const t0 = process.hrtime.bigint();
  const { actions, summary: solverSummary } = cfg.runner();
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
      hunt_status: s.hunt_status,
      extraction_state: s.extraction_state,
      hp_end: s.hp,
      armor_end: s.armor,
      damage_taken: s.damage_taken,
      hits_received: s.hits_received,
      shots: s.shots,
      hits: s.hits,
      elite_alive: s.elite_alive,
      elite_hp_end: s.elite_hp,
      solve_wall_ms: elapsedMs,
      actions_sha256: v.run1.actions_sha256,
    },
  };
  const outPath = path.join(outDir, `${GAME_ID}_${cfg.name}.json`);
  fs.writeFileSync(outPath, JSON.stringify(record));
  console.log(
    `[${cfg.name}] ok=${v.ok} outcome=${s.outcome} score=${record.final_score} ticks=${s.ticks} (${s.sim_time}s) ` +
    `kills=${s.kills} hs=${s.headshots} contracts=${s.contracts_done}/2 hp=${s.hp} dmg=${s.damage_taken} ` +
    `def=${s.defense_status}(${s.defense_progress}) hunt=${s.hunt_status}(eliteHp=${s.elite_hp}) ex=${s.extraction_state} ` +
    `pos=(${s.px},${s.pz}) wall=${elapsedMs}ms hash=${record.determinism_hash.slice(0, 18)}...`
  );
  results.push({ name: cfg.name, seed: cfg.seed, tier: cfg.tier, score: record.final_score, summary: s, hash: record.determinism_hash, actions_sha256: v.run1.actions_sha256, file: path.basename(outPath), wall_ms: elapsedMs });
}

fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({ game_id: GAME_ID, commit_sha: UPSTREAM_COMMIT, verified_at: now, results }, null, 2));
console.log(`Wrote ${results.length} verified runs to ${outDir}`);
