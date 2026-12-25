import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LOOP_TICKS,
  TICKS_PER_SECOND,
  replayEpisode,
  runEpisode,
} from './adapter.js'
import type { EpisodeResult } from './adapter.js'
import { DEFAULT_KITE_PARAMS, makeBaselineReactive, makeTasKiting } from './solvers.js'
import type { KiteParams } from './solvers.js'

const COMMIT_SHA = '66c01811'
const GAME_ID = 'ext_js_ecsia'
const LEVEL_ID = 'echo_survivors_loop90s'
const OVERDRIVE = 1
const SEEDS = [42, 99]
const SEARCH_TRIALS = 64
const OUT_RUNS_DIR = '/tmp/open-tas-ext-batch37-work/runs'
const OUT_SUMMARY_PATH = '/tmp/open-tas-ext-batch37-work/ext_js_ecsia/summary.json'

function mulberry32(seed: number): () => number {
  let s = seed >>> 0 || 0x9e3779b9
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function isBetter(a: EpisodeResult, b: EpisodeResult): boolean {
  if (a.survived !== b.survived) return a.survived
  if (a.bossDown !== b.bossDown) return a.bossDown
  if (a.ticks !== b.ticks) return a.ticks > b.ticks
  if (a.kills !== b.kills) return a.kills > b.kills
  if (a.playerHp !== b.playerHp) return a.playerHp > b.playerHp
  return a.playerPow > b.playerPow
}

function sampleCandidates(seed: number, count: number): KiteParams[] {
  const rng = mulberry32(seed * 7919 + 1337)
  const list: KiteParams[] = [
    DEFAULT_KITE_PARAMS,
    { ...DEFAULT_KITE_PARAMS, orbitSign: -1 },
    {
      ...DEFAULT_KITE_PARAMS,
      enemyRadius: 88,
      enemyWeight: 2.2,
      wallMargin: 52,
      wallWeight: 18,
      orbitWeight: 6.5,
      gemPowerWeight: 9.0,
      gemNovaWeight: 12.0,
      commitTicks: 1,
    },
    {
      ...DEFAULT_KITE_PARAMS,
      enemyRadius: 60,
      enemyWeight: 1.8,
      enemyPower: 2.0,
      wallMargin: 48,
      wallWeight: 16,
      centerPull: 3.5,
      orbitWeight: 8.0,
      gemPowerWeight: 11.0,
      gemHealWeight: 14.0,
      gemNovaWeight: 15.0,
      gemRange: 180,
      dangerRadius: 26,
      dangerCount: 2,
      bossRadius: 110,
      bossWeight: 6.5,
      bossOrbitWeight: 7.0,
      commitTicks: 1,
    },
  ]
  const pick = (lo: number, hi: number) => Math.round((lo + rng() * (hi - lo)) * 100) / 100
  const pickInt = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1))

  while (list.length < count) {
    list.push({
      enemyRadius: pick(42, 110),
      enemyWeight: pick(0.8, 3.6),
      enemyPower: pick(1.2, 2.8),
      wallMargin: pick(28, 70),
      wallWeight: pick(6, 26),
      centerPull: pick(0.5, 5.5),
      orbitWeight: pick(1.5, 11.0),
      orbitSign: rng() < 0.5 ? 1 : -1,
      gemPowerWeight: pick(2.0, 16.0),
      gemHealWeight: pick(4.0, 18.0),
      gemHealHpThresh: pick(0.5, 0.92),
      gemNovaWeight: pick(3.0, 20.0),
      gemRange: pick(80, 220),
      dangerRadius: pick(16, 36),
      dangerCount: pickInt(1, 5),
      bossRadius: pick(65, 150),
      bossWeight: pick(2.0, 10.0),
      bossOrbitWeight: pick(1.0, 10.0),
      commitTicks: pickInt(1, 4),
    })
  }
  return list
}

function assertReplayMatch(label: string, r1: EpisodeResult, r2: EpisodeResult): void {
  const checks: [string, unknown, unknown][] = [
    ['ticks', r1.ticks, r2.ticks],
    ['survived', r1.survived, r2.survived],
    ['dead', r1.dead, r2.dead],
    ['bossDown', r1.bossDown, r2.bossDown],
    ['kills', r1.kills, r2.kills],
    ['playerHp', r1.playerHp, r2.playerHp],
    ['playerPow', r1.playerPow, r2.playerPow],
    ['fnvHashHex', r1.fnvHashHex, r2.fnvHashHex],
    ['actionsSha256', r1.actionsSha256, r2.actionsSha256],
    ['determinismHash', r1.determinismHash, r2.determinismHash],
  ]
  for (const [k, a, b] of checks) {
    if (a !== b) {
      throw new Error(`Double-run mismatch [${label}] on ${k}: run1=${String(a)} vs run2=${String(b)}`)
    }
  }
}

function buildReplayJson(
  agentId: string,
  res: EpisodeResult,
  extraMeta: Record<string, unknown>,
) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: res.seed,
    tick_rate_hz: TICKS_PER_SECOND,
    actions: res.actionsRle,
    final_score: res.kills,
    frames_or_moves: res.ticks,
    metric_label: 'kills',
    higher_is_better: true,
    determinism_hash: res.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: 'Echo Survivors (andymai/ecsia demo), headless serial ECS @ 60 Hz, 8-way+idle RLE action stream [dir, count].',
    extra: {
      encoding: 'rle_dir_count',
      overdrive: res.overdrive,
      survived_90s: res.survived,
      dead: res.dead,
      boss_down: res.bossDown,
      boss_hp_remaining: res.bossHpRemaining,
      ticks_survived: res.ticks,
      max_ticks: LOOP_TICKS,
      kills: res.kills,
      player_hp: res.playerHp,
      player_pow: res.playerPow,
      final_enemies: res.finalEnemies,
      fnv_state_hash: res.fnvHashHex,
      actions_sha256: res.actionsSha256,
      rle_runs: res.actionsRle.length,
      ...extraMeta,
    },
  }
}

async function main() {
  mkdirSync(OUT_RUNS_DIR, { recursive: true })
  const summaryRows: Array<Record<string, unknown>> = []

  for (const seed of SEEDS) {
    console.log(`\n=== Seed ${seed} ===`)

    // 1) Baseline reactive
    const base1 = await runEpisode(seed, makeBaselineReactive(), LOOP_TICKS, OVERDRIVE)
    const base2 = await replayEpisode(seed, base1.actionsRle, LOOP_TICKS, OVERDRIVE)
    assertReplayMatch(`baseline_s${seed}`, base1, base2)
    console.log(
      `[baseline s${seed}] ticks=${base1.ticks}/${LOOP_TICKS} survived=${base1.survived} bossDown=${base1.bossDown} kills=${base1.kills} hp=${base1.playerHp} pow=${base1.playerPow} rle=${base1.actionsRle.length} fnv=${base1.fnvHashHex} ms=${base1.wallMs}`,
    )

    const baseFile = `ext_js_ecsia_echo_survivors_s${seed}_baseline.json`
    writeFileSync(
      join(OUT_RUNS_DIR, baseFile),
      JSON.stringify(buildReplayJson('baseline_reactive', base1, {}), null, 2) + '\n',
    )
    summaryRows.push({
      file: baseFile,
      seed,
      agent_id: 'baseline_reactive',
      ticks: base1.ticks,
      survived: base1.survived,
      boss_down: base1.bossDown,
      kills: base1.kills,
      player_hp: base1.playerHp,
      player_pow: base1.playerPow,
      rle_runs: base1.actionsRle.length,
      fnv_state_hash: base1.fnvHashHex,
      actions_sha256: base1.actionsSha256,
      determinism_hash: base1.determinismHash,
      verified_double_run: true,
    })

    // 2) TAS kiting search
    const candidates = sampleCandidates(seed, SEARCH_TRIALS)
    let bestRes: EpisodeResult | null = null
    let bestParams: KiteParams | null = null
    let bestIdx = -1

    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i]!
      const r = await runEpisode(seed, makeTasKiting(p), LOOP_TICKS, OVERDRIVE)
      if (bestRes === null || isBetter(r, bestRes)) {
        bestRes = r
        bestParams = p
        bestIdx = i
      }
    }

    if (bestRes === null || bestParams === null) {
      throw new Error(`No TAS result for seed ${seed}`)
    }

    const tas2 = await replayEpisode(seed, bestRes.actionsRle, LOOP_TICKS, OVERDRIVE)
    assertReplayMatch(`tas_s${seed}`, bestRes, tas2)
    console.log(
      `[tas      s${seed}] (cand #${bestIdx}/${candidates.length}) ticks=${bestRes.ticks}/${LOOP_TICKS} survived=${bestRes.survived} bossDown=${bestRes.bossDown} kills=${bestRes.kills} hp=${bestRes.playerHp} pow=${bestRes.playerPow} rle=${bestRes.actionsRle.length} fnv=${bestRes.fnvHashHex} ms=${bestRes.wallMs}`,
    )

    const tasFile = `ext_js_ecsia_echo_survivors_s${seed}_tas.json`
    writeFileSync(
      join(OUT_RUNS_DIR, tasFile),
      JSON.stringify(
        buildReplayJson('tas_kiting_opt', bestRes, {
          search_trials: candidates.length,
          best_candidate_idx: bestIdx,
          solver_params: bestParams,
        }),
        null,
        2,
      ) + '\n',
    )
    summaryRows.push({
      file: tasFile,
      seed,
      agent_id: 'tas_kiting_opt',
      ticks: bestRes.ticks,
      survived: bestRes.survived,
      boss_down: bestRes.bossDown,
      kills: bestRes.kills,
      player_hp: bestRes.playerHp,
      player_pow: bestRes.playerPow,
      rle_runs: bestRes.actionsRle.length,
      fnv_state_hash: bestRes.fnvHashHex,
      actions_sha256: bestRes.actionsSha256,
      determinism_hash: bestRes.determinismHash,
      verified_double_run: true,
      delta_kills_vs_baseline: bestRes.kills - base1.kills,
      delta_ticks_vs_baseline: bestRes.ticks - base1.ticks,
      best_candidate_idx: bestIdx,
      solver_params: bestParams,
    })
  }

  writeFileSync(
    OUT_SUMMARY_PATH,
    JSON.stringify(
      {
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: LEVEL_ID,
        overdrive: OVERDRIVE,
        max_ticks: LOOP_TICKS,
        tick_rate_hz: TICKS_PER_SECOND,
        search_trials_per_seed: SEARCH_TRIALS,
        runs: summaryRows,
      },
      null,
      2,
    ) + '\n',
  )
  console.log(`\nWrote summary to ${OUT_SUMMARY_PATH}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
