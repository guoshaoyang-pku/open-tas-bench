import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASELINE_T_POLICY, type TPolicyConfig } from './policy.js';
import { runMatch, TICK_RATE, type SimResult } from './harness.js';

const MAP_NAME = 'dust2';
const TEAM_SIZE = 5;
const MAX_TICKS = 60000;
const SEEDS = [42, 99];
const COMMIT_SHA = '2372c670';
const GAME_ID = 'ext_js_cs2_clone';
const VERIFIED_AT = new Date().toISOString();

const OUT_DIR = process.env.OUT_DIR ?? '.';

const TAS_CANDIDATES: TPolicyConfig[] = [
  {
    name: 'tas_smart_split_stop_util',
    buyMode: 'smart_tas',
    siteStrategy: 'split_AB',
    stopToShoot: true,
    maxFireDist: 1400,
    reloadThreshold: 0.25,
    maxBloomToMoveFire: 0.02,
    walkNearSiteDist: 180,
    aggressivePlant: true,
    knifeRange: 44,
    useUtility: true,
    farTapInterval: 4,
    farTapDist: 480,
  },
  {
    name: 'tas_force_A_stop_tap',
    buyMode: 'force_rifle',
    siteStrategy: 'A',
    stopToShoot: true,
    maxFireDist: 1500,
    reloadThreshold: 0.25,
    maxBloomToMoveFire: 0.015,
    walkNearSiteDist: 140,
    aggressivePlant: true,
    knifeRange: 44,
    useUtility: false,
    farTapInterval: 3,
    farTapDist: 420,
  },
  {
    name: 'tas_smart_A_stop_fast',
    buyMode: 'smart_tas',
    siteStrategy: 'A',
    stopToShoot: true,
    maxFireDist: 1400,
    reloadThreshold: 0.25,
    maxBloomToMoveFire: 0.015,
    walkNearSiteDist: 0,
    aggressivePlant: true,
    knifeRange: 44,
    useUtility: false,
    farTapInterval: 2,
    farTapDist: 520,
  },
  {
    name: 'tas_force_A_stop_spray',
    buyMode: 'force_rifle',
    siteStrategy: 'A',
    stopToShoot: true,
    maxFireDist: 1500,
    reloadThreshold: 0.25,
    maxBloomToMoveFire: 0.01,
    walkNearSiteDist: 0,
    aggressivePlant: true,
    knifeRange: 44,
    useUtility: false,
    farTapInterval: 1,
    farTapDist: 9999,
  },
  {
    name: 'tas_smart_B_stop_fast',
    buyMode: 'smart_tas',
    siteStrategy: 'B',
    stopToShoot: true,
    maxFireDist: 1400,
    reloadThreshold: 0.25,
    maxBloomToMoveFire: 0.015,
    walkNearSiteDist: 0,
    aggressivePlant: true,
    knifeRange: 44,
    useUtility: false,
    farTapInterval: 2,
    farTapDist: 520,
  },
];

function doubleRunVerify(seed: number, policy: TPolicyConfig): SimResult {
  const r1 = runMatch({ mapName: MAP_NAME, seed, teamSize: TEAM_SIZE, maxTicks: MAX_TICKS, tPolicy: policy, recordActions: true });
  const r2 = runMatch({ mapName: MAP_NAME, seed, teamSize: TEAM_SIZE, maxTicks: MAX_TICKS, tPolicy: policy, recordActions: true });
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

function toSubmissionJson(r: SimResult, agentId: string, notes: string) {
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

function better(a: SimResult, b: SimResult): boolean {
  if (a.finalScore !== b.finalScore) return a.finalScore > b.finalScore;
  return a.ticks < b.ticks;
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const summary: Record<string, unknown> = {
    game_id: GAME_ID,
    upstream_repo: 'soham2008xyz/cs2-clone',
    commit_sha: COMMIT_SHA,
    map: MAP_NAME,
    team_size: TEAM_SIZE,
    tick_rate_hz: TICK_RATE,
    verified_at: VERIFIED_AT,
    seeds: {},
  };

  for (const seed of SEEDS) {
    console.log(`\n=== Seed ${seed} ===`);
    const base = doubleRunVerify(seed, BASELINE_T_POLICY);
    console.log(
      `[baseline] score=${base.finalScore} rounds=${base.tRounds}-${base.ctRounds} kills=${base.tKills} plants=${base.tPlants} ticks=${base.ticks} hash=${base.determinismHash.slice(0, 18)}...`,
    );

    let bestRes: SimResult | null = null;
    let bestPolicy: TPolicyConfig | null = null;
    const candidateLogs: Array<Record<string, unknown>> = [];

    for (const cand of TAS_CANDIDATES) {
      const r = runMatch({ mapName: MAP_NAME, seed, teamSize: TEAM_SIZE, maxTicks: MAX_TICKS, tPolicy: cand, recordActions: false });
      console.log(
        `  [cand] ${cand.name}: score=${r.finalScore} rounds=${r.tRounds}-${r.ctRounds} kills=${r.tKills} plants=${r.tPlants} ticks=${r.ticks}`,
      );
      candidateLogs.push({
        policy: cand.name,
        score: r.finalScore,
        t_rounds: r.tRounds,
        ct_rounds: r.ctRounds,
        t_kills: r.tKills,
        t_plants: r.tPlants,
        ticks: r.ticks,
      });
      if (!bestRes || better(r, bestRes)) {
        bestRes = r;
        bestPolicy = cand;
      }
    }

    const tasVerified = doubleRunVerify(seed, bestPolicy!);
    console.log(
      `[tas_best] ${bestPolicy!.name}: score=${tasVerified.finalScore} (delta=${tasVerified.finalScore - base.finalScore >= 0 ? '+' : ''}${tasVerified.finalScore - base.finalScore}) rounds=${tasVerified.tRounds}-${tasVerified.ctRounds} kills=${tasVerified.tKills} plants=${tasVerified.tPlants} ticks=${tasVerified.ticks} hash=${tasVerified.determinismHash.slice(0, 18)}...`,
    );

    const baseFile = `ext_js_cs2_clone_${MAP_NAME}_baseline_seed${seed}.json`;
    const tasFile = `ext_js_cs2_clone_${MAP_NAME}_tas_seed${seed}.json`;
    writeFileSync(
      join(OUT_DIR, baseFile),
      JSON.stringify(
        toSubmissionJson(
          base,
          'baseline_pistol_rush',
          `Baseline pistol-only rush policy (no buy/armor/stop-to-shoot/plant discipline) on ${MAP_NAME} 5v5 MR12, double-run verified.`,
        ),
        null,
        2,
      ),
    );
    writeFileSync(
      join(OUT_DIR, tasFile),
      JSON.stringify(
        toSubmissionJson(
          tasVerified,
          bestPolicy!.name,
          `TAS-optimized policy (${bestPolicy!.name}) with economy/loadout optimization, stop-to-shoot spread gating, reload discipline, and objective execution on ${MAP_NAME} 5v5 MR12, double-run verified.`,
        ),
        null,
        2,
      ),
    );

    (summary.seeds as Record<string, unknown>)[String(seed)] = {
      baseline: {
        file: baseFile,
        policy: base.policyName,
        final_score: base.finalScore,
        t_rounds: base.tRounds,
        ct_rounds: base.ctRounds,
        t_kills: base.tKills,
        t_deaths: base.tDeaths,
        t_plants: base.tPlants,
        t_explodes: base.tExplodes,
        ct_defuses: base.ctDefuses,
        ticks: base.ticks,
        won_match: base.wonMatch,
        determinism_hash: base.determinismHash,
        actions_sha256: base.actionsSha256,
        action_count: base.actionCount,
        verified_double_run: true,
      },
      tas_optimized: {
        file: tasFile,
        policy: tasVerified.policyName,
        final_score: tasVerified.finalScore,
        score_delta: tasVerified.finalScore - base.finalScore,
        t_rounds: tasVerified.tRounds,
        ct_rounds: tasVerified.ctRounds,
        t_kills: tasVerified.tKills,
        t_deaths: tasVerified.tDeaths,
        t_plants: tasVerified.tPlants,
        t_explodes: tasVerified.tExplodes,
        ct_defuses: tasVerified.ctDefuses,
        ticks: tasVerified.ticks,
        won_match: tasVerified.wonMatch,
        determinism_hash: tasVerified.determinismHash,
        actions_sha256: tasVerified.actionsSha256,
        action_count: tasVerified.actionCount,
        verified_double_run: true,
      },
      candidates: candidateLogs,
    };
  }

  writeFileSync(join(OUT_DIR, 'summary.json'), JSON.stringify(summary, null, 2));
  console.log('\nDONE. Wrote runs and summary.json to', OUT_DIR);
}

main();
