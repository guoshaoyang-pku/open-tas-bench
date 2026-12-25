import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type TPolicyV2Config } from './policy_v2.js';
import { runMatchV2, TICK_RATE, type SimV2Result } from './harness_v2.js';

const MAP_NAME = 'dust2';
const TEAM_SIZE = 5;
const MAX_TICKS = 60000;
const SEEDS = [42, 99];
const COMMIT_SHA = '2372c670';
const GAME_ID = 'ext_js_cs2_clone';
const VERIFIED_AT = new Date().toISOString();
const OUT_DIR = process.env.OUT_DIR ?? '.';

const V1_REF: Record<number, { t_rounds: number; ct_rounds: number; t_kills: number; t_deaths: number; t_plants: number; final_score: number; ticks: number }> = {
  42: { t_rounds: 13, ct_rounds: 0, t_kills: 65, t_deaths: 0, t_plants: 9, final_score: 21300, ticks: 13207 },
  99: { t_rounds: 13, ct_rounds: 6, t_kills: 63, t_deaths: 0, t_plants: 5, final_score: 20750, ticks: 59373 },
};

const BASE: TPolicyV2Config = {
  name: 'base',
  buyMode: 'mac10_rush',
  buyKitCT: true,
  siteStrategy: 'hunt_all',
  ctStrategy: 'hunt_all',
  knifeRunDist: 0,
  stopToShoot: true,
  stopMinDist: 0,
  maxFireDist: 1500,
  reloadThreshold: 0.25,
  maxBloomToMoveFire: 0.015,
  walkNearSiteDist: 0,
  aggressivePlant: true,
  plantWhenEnemyDist: 260,
  knifeRange: 44,
  useUtility: false,
  farTapInterval: 1,
  farTapDist: 9999,
  repathInterval: 20,
  directChaseVis: false,
  dodgeOnReload: false,
  waitForPlantMarginPx: 0,
  defuseDist: 52,
  buyHE: false,
  spreadHunters: false,
};

const CANDIDATES: TPolicyV2Config[] = [
  // Verified 13-0 0-death anchors
  { ...BASE, name: 'v2_mac10_rush_sm0_k0', buyMode: 'mac10_rush', stopMinDist: 0, knifeRunDist: 0 },
  { ...BASE, name: 'v2_mac10_rush_sm200_k0', buyMode: 'mac10_rush', stopMinDist: 200, knifeRunDist: 0 },
  { ...BASE, name: 'v2_mac10_rush_sm260_k0', buyMode: 'mac10_rush', stopMinDist: 260, knifeRunDist: 0 },
  { ...BASE, name: 'v2_mac10_to_rifle_sm0_k0', buyMode: 'mac10_to_rifle', stopMinDist: 0, knifeRunDist: 0 },
  { ...BASE, name: 'v2_force_rifle_sm0_k0', buyMode: 'force_rifle', stopMinDist: 0, knifeRunDist: 0 },
  // Micro-tuned mac10_rush for sub-9400t 13-0 0d
  { ...BASE, name: 'v2_mac10_rush_b008_k0', buyMode: 'mac10_rush', maxBloomToMoveFire: 0.008 },
  { ...BASE, name: 'v2_mac10_rush_b010_k0', buyMode: 'mac10_rush', maxBloomToMoveFire: 0.01 },
  { ...BASE, name: 'v2_mac10_rush_b020_k0', buyMode: 'mac10_rush', maxBloomToMoveFire: 0.02 },
  { ...BASE, name: 'v2_mac10_rush_sm0_k850', buyMode: 'mac10_rush', knifeRunDist: 850 },
  { ...BASE, name: 'v2_mac10_rush_sm0_k950', buyMode: 'mac10_rush', knifeRunDist: 950 },
  { ...BASE, name: 'v2_mac10_rush_sm0_k1100', buyMode: 'mac10_rush', knifeRunDist: 1100 },
  { ...BASE, name: 'v2_mac10_rush_sm0_r10', buyMode: 'mac10_rush', repathInterval: 10 },
  { ...BASE, name: 'v2_mac10_rush_sm0_r15', buyMode: 'mac10_rush', repathInterval: 15 },
  { ...BASE, name: 'v2_mac10_rush_sm0_sp1', buyMode: 'mac10_rush', spreadHunters: true },
  { ...BASE, name: 'v2_mac10_rush_sm0_sp1_k850', buyMode: 'mac10_rush', spreadHunters: true, knifeRunDist: 850 },
  { ...BASE, name: 'v2_mac10_rush_sm0_d1', buyMode: 'mac10_rush', directChaseVis: true },
  { ...BASE, name: 'v2_mac10_rush_sm0_he', buyMode: 'mac10_rush', buyHE: true },
  { ...BASE, name: 'v2_mac10_rush_sm0_tap2_650', buyMode: 'mac10_rush', farTapInterval: 2, farTapDist: 650 },
  { ...BASE, name: 'v2_mac10_rush_sm0_r10_b010', buyMode: 'mac10_rush', repathInterval: 10, maxBloomToMoveFire: 0.01 },
  { ...BASE, name: 'v2_mac10_rush_sm0_r15_k850', buyMode: 'mac10_rush', repathInterval: 15, knifeRunDist: 850 },
  { ...BASE, name: 'v2_mac10_to_rifle_sm0_k850', buyMode: 'mac10_to_rifle', knifeRunDist: 850 },
  { ...BASE, name: 'v2_force_rifle_sm0_k850', buyMode: 'force_rifle', knifeRunDist: 850 },
  { ...BASE, name: 'v2_force_rifle_sm0_r10', buyMode: 'force_rifle', repathInterval: 10 },
  { ...BASE, name: 'v2_force_rifle_sm0_sp1', buyMode: 'force_rifle', spreadHunters: true },
  { ...BASE, name: 'v2_smart_tas_sm0_k0', buyMode: 'smart_tas', stopMinDist: 0, knifeRunDist: 0 },
  { ...BASE, name: 'v2_smart_tas_sm0_r10', buyMode: 'smart_tas', stopMinDist: 0, repathInterval: 10 },
];

function isPerfect(r: SimV2Result): boolean {
  return r.wonMatch && r.tRounds === 13 && r.ctRounds === 0 && r.tDeaths === 0;
}

function betterV2(a: SimV2Result, b: SimV2Result): boolean {
  const ap = isPerfect(a) ? 1 : 0;
  const bp = isPerfect(b) ? 1 : 0;
  if (ap !== bp) return ap > bp;
  if (a.tDeaths === 0 !== (b.tDeaths === 0)) return a.tDeaths === 0;
  if (a.ticks !== b.ticks) return a.ticks < b.ticks;
  return a.finalScore > b.finalScore;
}

function doubleRunVerify(seed: number, policy: TPolicyV2Config): SimV2Result {
  const r1 = runMatchV2({ mapName: MAP_NAME, seed, teamSize: TEAM_SIZE, maxTicks: MAX_TICKS, tPolicy: policy, recordActions: true });
  const r2 = runMatchV2({ mapName: MAP_NAME, seed, teamSize: TEAM_SIZE, maxTicks: MAX_TICKS, tPolicy: policy, recordActions: true });
  if (
    r1.determinismHash !== r2.determinismHash ||
    r1.actionsSha256 !== r2.actionsSha256 ||
    r1.finalScore !== r2.finalScore ||
    r1.ticks !== r2.ticks
  ) {
    throw new Error(
      `DETERMINISM MISMATCH seed=${seed} policy=${policy.name}: ` +
        `h1=${r1.determinismHash} h2=${r2.determinismHash} ` +
        `a1=${r1.actionsSha256} a2=${r2.actionsSha256}`,
    );
  }
  return r1;
}

function toSubmissionJson(r: SimV2Result, agentId: string, notes: string) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `${MAP_NAME}_5v5_mr12`,
    rng_seed: r.seed,
    tick_rate_hz: TICK_RATE,
    actions: r.actions,
    final_score: r.finalScore,
    frames_or_moves: r.ticks,
    metric_label: 'tactical_score (1000*rounds_won + 100*kills + 200*plants + 150*explodes - 50*rounds_lost)',
    higher_is_better: true,
    determinism_hash: r.determinismHash,
    agent_id: agentId,
    verified_at: VERIFIED_AT,
    verified_double_run: true,
    notes,
    extra: {
      version: 'v2',
      map: r.mapName,
      policy: r.policyName,
      actions_sha256: r.actionsSha256,
      action_count: r.actionCount,
      rounds_played: r.roundsPlayed,
      t_rounds: r.tRounds,
      ct_rounds: r.ctRounds,
      t_kills: r.tKills,
      t_deaths: r.tDeaths,
      t_plants: r.tPlants,
      t_explodes: r.tExplodes,
      ct_defuses: r.ctDefuses,
      won_match: r.wonMatch,
      winner: r.winner,
      ticks: r.ticks,
      duration_sec: Math.round((r.ticks / TICK_RATE) * 100) / 100,
    },
  };
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const summary: Record<string, unknown> = {
    game_id: GAME_ID,
    version: 'v2',
    upstream_repo: 'soham2008xyz/cs2-clone',
    commit_sha: COMMIT_SHA,
    map: MAP_NAME,
    team_size: TEAM_SIZE,
    tick_rate_hz: TICK_RATE,
    verified_at: VERIFIED_AT,
    seeds: {},
  };

  for (const seed of SEEDS) {
    console.log(`\n=== V2 SOLVER seed=${seed} ===`);
    let bestRes: SimV2Result | null = null;
    let bestPolicy: TPolicyV2Config | null = null;
    const candidateLogs: Array<Record<string, unknown>> = [];

    for (const cand of CANDIDATES) {
      const r = runMatchV2({ mapName: MAP_NAME, seed, teamSize: TEAM_SIZE, maxTicks: MAX_TICKS, tPolicy: cand, recordActions: false });
      console.log(
        `  [cand] ${cand.name.padEnd(30)} ${r.tRounds}-${r.ctRounds} K/D=${r.tKills}/${r.tDeaths} pl=${r.tPlants} score=${r.finalScore} ticks=${r.ticks}`,
      );
      candidateLogs.push({
        policy: cand.name,
        t_rounds: r.tRounds,
        ct_rounds: r.ctRounds,
        t_kills: r.tKills,
        t_deaths: r.tDeaths,
        t_plants: r.tPlants,
        score: r.finalScore,
        ticks: r.ticks,
      });
      if (!bestRes || betterV2(r, bestRes)) {
        bestRes = r;
        bestPolicy = cand;
      }
    }

    const v2 = doubleRunVerify(seed, bestPolicy!);
    const v1 = V1_REF[seed];
    const tickDelta = v2.ticks - v1.ticks;
    const scoreDelta = v2.finalScore - v1.final_score;
    const outFile = `ext_js_cs2_clone_${MAP_NAME}_tas_v2_seed${seed}.json`;
    writeFileSync(
      join(OUT_DIR, outFile),
      JSON.stringify(
        toSubmissionJson(
          v2,
          bestPolicy!.name,
          `TAS v2 polish (${bestPolicy!.name}) on ${MAP_NAME} 5v5 MR12: ${v2.tRounds}-${v2.ctRounds}, ${v2.tKills}/${v2.tDeaths} K/D, ${v2.ticks}t (delta ${tickDelta}t vs v1 ${v1.ticks}t), exact @cs2d/shared physics, double-run verified.`,
        ),
        null,
        2,
      ),
    );

    console.log(
      `[V2 BEST] ${bestPolicy!.name}: ${v2.tRounds}-${v2.ctRounds} K/D=${v2.tKills}/${v2.tDeaths} pl=${v2.tPlants} score=${v2.finalScore} (${scoreDelta >= 0 ? '+' : ''}${scoreDelta} vs v1) ticks=${v2.ticks} (${tickDelta >= 0 ? '+' : ''}${tickDelta} vs v1) hash=${v2.determinismHash} actions=${v2.actionsSha256}`,
    );

    (summary.seeds as Record<string, unknown>)[String(seed)] = {
      v1_ref: v1,
      v2_best: {
        file: outFile,
        policy: v2.policyName,
        final_score: v2.finalScore,
        score_delta_vs_v1: scoreDelta,
        t_rounds: v2.tRounds,
        ct_rounds: v2.ctRounds,
        t_kills: v2.tKills,
        t_deaths: v2.tDeaths,
        t_plants: v2.tPlants,
        t_explodes: v2.tExplodes,
        ct_defuses: v2.ctDefuses,
        ticks: v2.ticks,
        ticks_delta_vs_v1: tickDelta,
        duration_sec: Math.round((v2.ticks / TICK_RATE) * 100) / 100,
        won_match: v2.wonMatch,
        determinism_hash: v2.determinismHash,
        actions_sha256: v2.actionsSha256,
        action_count: v2.actionCount,
        verified_double_run: true,
      },
      candidates: candidateLogs,
    };
  }

  writeFileSync(join(OUT_DIR, 'summary_v2.json'), JSON.stringify(summary, null, 2));
  console.log('\nDONE. Wrote v2 runs and summary_v2.json to', OUT_DIR);
}

main();
