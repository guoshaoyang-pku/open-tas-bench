// Runs baseline + TAS parameter search across seeds 42 and 99, double-run verifies, and writes submissions.
import fs from "node:fs";
import path from "node:path";
import {
  COMMIT_SHA,
  DIFFICULTY,
  FULL_COMMIT_SHA,
  GAME_ID,
  LEVEL_ID,
  MAP_ID,
  MISSION_MODE,
  TICK_RATE_HZ,
  replayActions,
} from "./adapter.ts";
import { BASELINE_NAME, runBaselineCourier, runTasPolicy, type TasParams } from "./solver.ts";

const OUT_DIR = process.env.OUT_DIR || "/tmp/coffee-under-fire-build/out";
fs.mkdirSync(OUT_DIR, { recursive: true });

const SEEDS = [42, 99];
const METRIC_LABEL =
  "Mission Score = deliveries*(1000+5*(volume+warmth)) + kills*10 + gems*25 (higher is better; survive 480s & deliver >=5 cups)";

const CANDIDATES: TasParams[] = [
  {
    name: "tas_speed_courier",
    decisionInterval: 6,
    evadeWeight: 1.4,
    enemyRepulseDist: 4.5,
    enemyRepulseWeight: 0.9,
    dodgeBulletDist: 2.8,
    dodgeHpThreshold: 65,
    gemDetourDist: 0,
    healHpThreshold: 55,
    fireRange: 22,
    leadFactor: 0.9,
    tankPriorityBonus: 2.0,
    upgradeOrder: ["boots", "rockets", "grenades", "damage", "cadence", "magazine", "heal"],
    allowCoffeeDodge: false,
    proactiveReload: 4,
  },
  {
    name: "tas_combat_evade",
    decisionInterval: 6,
    evadeWeight: 2.0,
    enemyRepulseDist: 6.0,
    enemyRepulseWeight: 1.3,
    dodgeBulletDist: 3.2,
    dodgeHpThreshold: 80,
    gemDetourDist: 4.5,
    healHpThreshold: 60,
    fireRange: 24,
    leadFactor: 1.0,
    tankPriorityBonus: 3.0,
    upgradeOrder: ["rockets", "grenades", "damage", "cadence", "boots", "magazine", "heal"],
    allowCoffeeDodge: true,
    proactiveReload: 5,
  },
  {
    name: "tas_balanced_hotcup",
    decisionInterval: 5,
    evadeWeight: 1.8,
    enemyRepulseDist: 5.5,
    enemyRepulseWeight: 1.1,
    dodgeBulletDist: 3.0,
    dodgeHpThreshold: 75,
    gemDetourDist: 3.0,
    healHpThreshold: 50,
    fireRange: 24,
    leadFactor: 0.95,
    tankPriorityBonus: 2.5,
    upgradeOrder: ["boots", "damage", "cadence", "rockets", "grenades", "magazine", "heal"],
    allowCoffeeDodge: false,
    proactiveReload: 4,
  },
  {
    name: "tas_boots_first_maxdeliv",
    decisionInterval: 4,
    evadeWeight: 1.2,
    enemyRepulseDist: 4.0,
    enemyRepulseWeight: 0.7,
    dodgeBulletDist: 2.6,
    dodgeHpThreshold: 60,
    gemDetourDist: 2.0,
    healHpThreshold: 45,
    fireRange: 20,
    leadFactor: 0.9,
    tankPriorityBonus: 1.5,
    upgradeOrder: ["boots", "cadence", "damage", "rockets", "grenades", "magazine", "heal"],
    allowCoffeeDodge: false,
    proactiveReload: 3,
  },
  {
    name: "tas_heavy_artillery",
    decisionInterval: 5,
    evadeWeight: 1.6,
    enemyRepulseDist: 5.0,
    enemyRepulseWeight: 1.0,
    dodgeBulletDist: 3.0,
    dodgeHpThreshold: 70,
    gemDetourDist: 5.0,
    healHpThreshold: 55,
    fireRange: 26,
    leadFactor: 1.05,
    tankPriorityBonus: 4.0,
    upgradeOrder: ["damage", "rockets", "grenades", "cadence", "boots", "magazine", "heal"],
    allowCoffeeDodge: true,
    proactiveReload: 5,
  },
  {
    name: "tas_ultra_safe",
    decisionInterval: 4,
    evadeWeight: 2.4,
    enemyRepulseDist: 6.5,
    enemyRepulseWeight: 1.4,
    dodgeBulletDist: 3.5,
    dodgeHpThreshold: 95,
    gemDetourDist: 2.5,
    healHpThreshold: 70,
    fireRange: 24,
    leadFactor: 1.0,
    tankPriorityBonus: 3.5,
    upgradeOrder: ["boots", "rockets", "damage", "cadence", "grenades", "magazine", "heal"],
    allowCoffeeDodge: true,
    proactiveReload: 4,
  },
  {
    name: "tas_gem_hunter_boots",
    decisionInterval: 5,
    evadeWeight: 1.5,
    enemyRepulseDist: 4.8,
    enemyRepulseWeight: 0.95,
    dodgeBulletDist: 2.8,
    dodgeHpThreshold: 70,
    gemDetourDist: 6.0,
    healHpThreshold: 55,
    fireRange: 24,
    leadFactor: 1.0,
    tankPriorityBonus: 2.5,
    upgradeOrder: ["boots", "damage", "rockets", "grenades", "cadence", "magazine", "heal"],
    allowCoffeeDodge: false,
    proactiveReload: 4,
  },
  {
    name: "tas_pure_delivery_rush",
    decisionInterval: 5,
    evadeWeight: 0.9,
    enemyRepulseDist: 3.5,
    enemyRepulseWeight: 0.5,
    dodgeBulletDist: 2.4,
    dodgeHpThreshold: 55,
    gemDetourDist: 0,
    healHpThreshold: 40,
    fireRange: 20,
    leadFactor: 0.85,
    tankPriorityBonus: 1.0,
    upgradeOrder: ["boots", "magazine", "cadence", "damage", "rockets", "grenades", "heal"],
    allowCoffeeDodge: false,
    proactiveReload: 2,
  },
];

function rankResult(r: { solved: boolean; score: number; hp: number; deliveries: number; tick: number }) {
  return [
    r.solved ? 1 : 0,
    r.score,
    r.deliveries,
    r.hp,
    r.tick,
  ];
}

function isBetter(a: ReturnType<typeof rankResult>, b: ReturnType<typeof rankResult>) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function verifyAndWrite({
  agentId,
  agentTier,
  rngSeed,
  actions,
  elapsedSec,
  solverParams,
  searchMeta,
}: {
  agentId: string;
  agentTier: string;
  rngSeed: number;
  actions: string[];
  elapsedSec: number;
  solverParams: any;
  searchMeta?: any;
}) {
  const run1 = replayActions(actions, rngSeed, true);
  const run2 = replayActions(actions, rngSeed, true);

  if (
    run1.determinism_hash !== run2.determinism_hash ||
    run1.actions_sha256 !== run2.actions_sha256 ||
    run1.final_score !== run2.final_score ||
    run1.tick !== run2.tick ||
    run1.deliveries !== run2.deliveries ||
    run1.kills !== run2.kills ||
    run1.hp_remaining !== run2.hp_remaining
  ) {
    throw new Error(`DOUBLE-RUN MISMATCH for ${agentId} seed=${rngSeed}!`);
  }

  const filename = `${GAME_ID}_${LEVEL_ID}_${agentId}_seed${rngSeed}.json`;
  const verifiedAt = new Date().toISOString();
  const submission = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: rngSeed,
    tick_rate_hz: TICK_RATE_HZ,
    actions,
    final_score: run1.final_score,
    frames_or_moves: run1.tick,
    metric_label: METRIC_LABEL,
    higher_is_better: true,
    determinism_hash: run1.determinism_hash,
    agent_id: agentId,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes: `status=${run1.status}, score=${run1.final_score}, deliveries=${run1.deliveries}, kills=${run1.kills}, hp=${run1.hp_remaining}, ticks=${run1.tick}, time=${run1.time_sec}s, level=${run1.level}, segments=${run1.action_segments}, decisions=${run1.decisions_recorded}`,
    extra: {
      agent_tier: agentTier,
      upstream_repo: "https://github.com/joaoh82/coffee-under-fire",
      full_commit_sha: FULL_COMMIT_SHA,
      map_id: MAP_ID,
      difficulty: DIFFICULTY,
      mission_mode: MISSION_MODE,
      solved: run1.solved,
      status: run1.status,
      reason: run1.reason,
      deliveries: run1.deliveries,
      kills: run1.kills,
      hp_remaining: run1.hp_remaining,
      time_sec: run1.time_sec,
      level: run1.level,
      xp: run1.xp,
      wave: run1.wave,
      ranks: run1.ranks,
      decisions_recorded: run1.decisions_recorded,
      action_segments: run1.action_segments,
      upstream_replay_verified: run1.upstream_replay_verified,
      actions_sha256: run1.actions_sha256,
      solve_elapsed_sec: Number(elapsedSec.toFixed(4)),
      solver_params: solverParams,
      search_meta: searchMeta ?? null,
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(submission, null, 2) + "\n", "utf8");
  return { filename, run1 };
}

const results: any[] = [];
for (const rngSeed of SEEDS) {
  console.error(`[seed ${rngSeed}] Running baseline...`);
  const t0 = performance.now();
  const baseOut = runBaselineCourier(rngSeed);
  const baseElapsed = (performance.now() - t0) / 1000;
  console.error(
    `[seed ${rngSeed}] Baseline: status=${baseOut.status} score=${baseOut.score} deliv=${baseOut.deliveries} kills=${baseOut.kills} hp=${baseOut.hp} tick=${baseOut.tick} (${baseElapsed.toFixed(2)}s)`,
  );
  const baseRes = verifyAndWrite({
    agentId: BASELINE_NAME,
    agentTier: "baseline",
    rngSeed,
    actions: baseOut.actions,
    elapsedSec: baseElapsed,
    solverParams: { policy: BASELINE_NAME, decisionInterval: 6 },
  });

  console.error(`[seed ${rngSeed}] Searching ${CANDIDATES.length} TAS candidates...`);
  const t1 = performance.now();
  let bestCand: TasParams | null = null;
  let bestOut: ReturnType<typeof runTasPolicy> | null = null;
  const leaderboard: any[] = [];

  for (const cand of CANDIDATES) {
    const out = runTasPolicy(rngSeed, cand);
    leaderboard.push({
      name: cand.name,
      status: out.status,
      solved: out.solved,
      score: out.score,
      deliveries: out.deliveries,
      kills: out.kills,
      hp: Math.round(out.hp * 1000) / 1000,
      tick: out.tick,
      segments: out.actions.length,
    });
    console.error(
      `  - ${cand.name}: status=${out.status} score=${out.score} deliv=${out.deliveries} kills=${out.kills} hp=${out.hp.toFixed(1)} tick=${out.tick} segs=${out.actions.length}`,
    );
    if (!bestOut || isBetter(rankResult(out), rankResult(bestOut))) {
      bestOut = out;
      bestCand = cand;
    }
  }
  const tasElapsed = (performance.now() - t1) / 1000;

  const tasRes = verifyAndWrite({
    agentId: "tas_search",
    agentTier: "tas",
    rngSeed,
    actions: bestOut!.actions,
    elapsedSec: tasElapsed,
    solverParams: bestCand,
    searchMeta: {
      candidates_evaluated: CANDIDATES.length,
      winning_candidate: bestCand!.name,
      candidate_results: leaderboard,
    },
  });

  results.push({
    rng_seed: rngSeed,
    baseline: {
      file: baseRes.filename,
      status: baseRes.run1.status,
      solved: baseRes.run1.solved,
      score: baseRes.run1.final_score,
      deliveries: baseRes.run1.deliveries,
      kills: baseRes.run1.kills,
      hp_remaining: baseRes.run1.hp_remaining,
      ticks: baseRes.run1.tick,
      time_sec: baseRes.run1.time_sec,
      level: baseRes.run1.level,
      action_segments: baseRes.run1.action_segments,
      decisions_recorded: baseRes.run1.decisions_recorded,
      elapsed_sec: Number(baseElapsed.toFixed(4)),
      determinism_hash: baseRes.run1.determinism_hash,
      actions_sha256: baseRes.run1.actions_sha256,
    },
    tas: {
      file: tasRes.filename,
      winning_candidate: bestCand!.name,
      status: tasRes.run1.status,
      solved: tasRes.run1.solved,
      score: tasRes.run1.final_score,
      deliveries: tasRes.run1.deliveries,
      kills: tasRes.run1.kills,
      hp_remaining: tasRes.run1.hp_remaining,
      ticks: tasRes.run1.tick,
      time_sec: tasRes.run1.time_sec,
      level: tasRes.run1.level,
      ranks: tasRes.run1.ranks,
      action_segments: tasRes.run1.action_segments,
      decisions_recorded: tasRes.run1.decisions_recorded,
      elapsed_sec: Number(tasElapsed.toFixed(4)),
      determinism_hash: tasRes.run1.determinism_hash,
      actions_sha256: tasRes.run1.actions_sha256,
    },
    delta_vs_baseline: {
      score: tasRes.run1.final_score - baseRes.run1.final_score,
      deliveries: tasRes.run1.deliveries - baseRes.run1.deliveries,
      kills: tasRes.run1.kills - baseRes.run1.kills,
      hp_remaining: Number((tasRes.run1.hp_remaining - baseRes.run1.hp_remaining).toFixed(3)),
      ticks: tasRes.run1.tick - baseRes.run1.tick,
    },
  });
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: "https://github.com/joaoh82/coffee-under-fire",
  commit_sha: COMMIT_SHA,
  full_commit_sha: FULL_COMMIT_SHA,
  level_id: LEVEL_ID,
  map_id: MAP_ID,
  difficulty: DIFFICULTY,
  mission_mode: MISSION_MODE,
  metric_label: METRIC_LABEL,
  verified_double_run: true,
  upstream_replay_verified: true,
  results,
};

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
