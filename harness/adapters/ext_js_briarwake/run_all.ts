import { writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  COMMIT_SHA,
  GAME_ID,
  TICK_RATE_HZ,
  loadUpstream,
  verifyDoubleRun,
  type RunResult,
} from './adapter.ts'
import { DEFAULT_TAS_PARAMS, runSolver, type TasParams } from './solvers.ts'

const SEEDS = [42, 99]
const TARGET_WAVES = 3
const GAME_MODE: 'classic' | 'enhanced' = 'classic'
const MAX_FRAMES = 18000 // 300s @ 60Hz
const LEVEL_ID = `classic_${TARGET_WAVES}waves_0death_fast`
const OUT_DIR = process.env.BRIARWAKE_OUT_DIR ?? '/tmp/open-tas-ext-batch38-work/runs'
const SUMMARY_PATH = path.join(path.dirname(new URL(import.meta.url).pathname), 'summary.json')

function rankRun(r: RunResult): number {
  // Strongly prefer full target clear with 0 deaths, then fewer frames (faster clear), then higher score
  const clearScore = r.wavesCleared >= TARGET_WAVES ? 1e9 : r.wavesCleared * 1e7
  const deathPenalty = r.deaths * 5e7
  const timeScore = r.wavesCleared >= TARGET_WAVES ? (MAX_FRAMES - r.framesOrMoves) * 500 : -r.framesOrMoves
  return clearScore - deathPenalty + timeScore + r.score
}

function makeRng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generateCandidates(count = 60): TasParams[] {
  const rng = makeRng(20261225)
  const candidates: TasParams[] = [
    DEFAULT_TAS_PARAMS,
    { ...DEFAULT_TAS_PARAMS, targetRowPref: 0.9, powerUpWeight: 2.2, aimWeight: 1.3 },
    { ...DEFAULT_TAS_PARAMS, targetRowPref: 0.55, powerUpWeight: 1.8, aimWeight: 1.5, spiderPriorityDist: 200 },
    { ...DEFAULT_TAS_PARAMS, targetRowPref: 0.35, lookaheadSec: 0.5, safePadX: 16, safePadY: 16, threatWeight: 260 },
    { ...DEFAULT_TAS_PARAMS, targetRowPref: 0.85, mushroomClearWeight: 0.8, aimWeight: 1.6, leadScale: 1.0 },
    { ...DEFAULT_TAS_PARAMS, targetRowPref: 0.7, powerUpWeight: 2.8, leadScale: 1.1, edgeAvoidWeight: 0.05 },
  ]
  while (candidates.length < count) {
    candidates.push({
      lookaheadSec: 0.25 + rng() * 0.35,
      safePadX: 9 + rng() * 11,
      safePadY: 8 + rng() * 11,
      threatWeight: 90 + rng() * 260,
      targetRowPref: 0.15 + rng() * 0.85,
      aimWeight: 0.6 + rng() * 1.6,
      powerUpWeight: 0.5 + rng() * 3.0,
      spiderPriorityDist: 100 + rng() * 160,
      leadScale: 0.4 + rng() * 0.85,
      mushroomClearWeight: rng() * 1.2,
      edgeAvoidWeight: rng() * 0.4,
      ufoPriority: 0.3 + rng() * 1.5,
      cornerEscapeMargin: 16 + rng() * 28,
    })
  }
  return candidates
}

function toSubmissionJson(
  r: RunResult,
  agentId: string,
  agentTier: 'baseline' | 'tas',
  solveElapsedSec: number,
  solverParams?: TasParams
) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: r.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: r.actions,
    score: r.score,
    frames_or_moves: r.framesOrMoves,
    metric_label: 'Score (higher is better; target 3 waves cleared, fastest clear, 0 deaths)',
    higher_is_better: true,
    determinism_hash: r.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `waves_cleared=${r.wavesCleared}/${r.targetWaves}, deaths=${r.deaths}, lives=${r.livesRemaining}, shots=${r.shotsFired}, powerups=${r.powerUpsCollected}, end_reason=${r.endReason}`,
    extra: {
      agent_tier: agentTier,
      game_mode: r.gameMode,
      target_waves: r.targetWaves,
      solved: r.solved,
      end_reason: r.endReason,
      game_over: r.gameOver,
      waves_cleared: r.wavesCleared,
      wave_reached: r.waveReached,
      wave_clear_ticks: r.waveClearTicks,
      deaths: r.deaths,
      lives_remaining: r.livesRemaining,
      shots_fired: r.shotsFired,
      powerups_collected: r.powerUpsCollected,
      actions_sha256: r.actionsSha256,
      solve_elapsed_sec: Number(solveElapsedSec.toFixed(3)),
      ...(solverParams ? { solver_params: solverParams } : {}),
    },
  }
}

async function main() {
  const mods = await loadUpstream()
  const candidates = generateCandidates(Number(process.env.CANDIDATES ?? 60))
  const summaryRows: any[] = []

  for (const seed of SEEDS) {
    // 1. Baseline
    const t0 = performance.now()
    const baseRun = await runSolver({
      seed,
      solver: 'baseline_reactive',
      gameMode: GAME_MODE,
      targetWaves: TARGET_WAVES,
      maxFrames: MAX_FRAMES,
    })
    const baseElapsed = (performance.now() - t0) / 1000
    verifyDoubleRun(mods, baseRun)

    const baseFile = path.join(OUT_DIR, `${GAME_ID}_baseline_reactive_seed${seed}.json`)
    const baseSub = toSubmissionJson(baseRun, 'baseline_reactive', 'baseline', baseElapsed)
    writeFileSync(baseFile, JSON.stringify(baseSub, null, 2))
    console.log(
      `[baseline seed=${seed}] waves=${baseRun.wavesCleared}/${TARGET_WAVES} deaths=${baseRun.deaths} ` +
        `frames=${baseRun.framesOrMoves} score=${baseRun.score} end=${baseRun.endReason} hash=${baseRun.determinismHash.slice(0, 18)}...`
    )

    // 2. TAS hyperparameter search
    const t1 = performance.now()
    let bestRun: RunResult | null = null
    let bestParams: TasParams = DEFAULT_TAS_PARAMS
    let bestRank = -Infinity

    for (let i = 0; i < candidates.length; i++) {
      const params = candidates[i]
      const r = await runSolver({
        seed,
        solver: 'tas_optimal',
        params,
        gameMode: GAME_MODE,
        targetWaves: TARGET_WAVES,
        maxFrames: MAX_FRAMES,
      })
      const rk = rankRun(r)
      if (rk > bestRank) {
        bestRank = rk
        bestRun = r
        bestParams = params
        console.log(`  [seed=${seed} cand=${i+1}/${candidates.length} new best] waves=${r.wavesCleared}/${TARGET_WAVES} deaths=${r.deaths} frames=${r.framesOrMoves} score=${r.score} end=${r.endReason}`)
      }
    }

    const tasElapsed = (performance.now() - t1) / 1000
    if (!bestRun) throw new Error(`No TAS run produced for seed ${seed}`)
    verifyDoubleRun(mods, bestRun)

    const tasFile = path.join(OUT_DIR, `${GAME_ID}_tas_optimal_seed${seed}.json`)
    const tasSub = toSubmissionJson(bestRun, 'tas_optimal', 'tas', tasElapsed, bestParams)
    writeFileSync(tasFile, JSON.stringify(tasSub, null, 2))
    console.log(
      `[tas_optimal seed=${seed}] waves=${bestRun.wavesCleared}/${TARGET_WAVES} deaths=${bestRun.deaths} ` +
        `frames=${bestRun.framesOrMoves} score=${bestRun.score} end=${bestRun.endReason} ` +
        `Δframes=${bestRun.framesOrMoves - baseRun.framesOrMoves} Δscore=${bestRun.score - baseRun.score} ` +
        `hash=${bestRun.determinismHash.slice(0, 18)}... (${tasElapsed.toFixed(1)}s)`
    )

    summaryRows.push({
      seed,
      baseline: {
        waves_cleared: baseRun.wavesCleared,
        deaths: baseRun.deaths,
        lives_remaining: baseRun.livesRemaining,
        frames_or_moves: baseRun.framesOrMoves,
        score: baseRun.score,
        shots_fired: baseRun.shotsFired,
        powerups_collected: baseRun.powerUpsCollected,
        solved: baseRun.solved,
        end_reason: baseRun.endReason,
        wave_clear_ticks: baseRun.waveClearTicks,
        determinism_hash: baseRun.determinismHash,
        actions_sha256: baseRun.actionsSha256,
        file: path.basename(baseFile),
      },
      tas_optimal: {
        waves_cleared: bestRun.wavesCleared,
        deaths: bestRun.deaths,
        lives_remaining: bestRun.livesRemaining,
        frames_or_moves: bestRun.framesOrMoves,
        score: bestRun.score,
        shots_fired: bestRun.shotsFired,
        powerups_collected: bestRun.powerUpsCollected,
        solved: bestRun.solved,
        end_reason: bestRun.endReason,
        wave_clear_ticks: bestRun.waveClearTicks,
        determinism_hash: bestRun.determinismHash,
        actions_sha256: bestRun.actionsSha256,
        solve_elapsed_sec: Number(tasElapsed.toFixed(3)),
        candidates_evaluated: candidates.length,
        solver_params: bestParams,
        file: path.basename(tasFile),
      },
      deltas: {
        waves_cleared: bestRun.wavesCleared - baseRun.wavesCleared,
        deaths: bestRun.deaths - baseRun.deaths,
        frames_or_moves: bestRun.framesOrMoves - baseRun.framesOrMoves,
        score: bestRun.score - baseRun.score,
      },
    })
  }

  writeFileSync(
    SUMMARY_PATH,
    JSON.stringify(
      {
        game_id: GAME_ID,
        upstream_repo: 'forbiddenlink/briarwake',
        upstream_name: 'Rootwyrm Remake',
        commit_sha: COMMIT_SHA,
        license: 'MIT',
        level_id: LEVEL_ID,
        game_mode: GAME_MODE,
        tick_rate_hz: TICK_RATE_HZ,
        target_waves: TARGET_WAVES,
        seeds: SEEDS,
        candidates_evaluated: candidates.length,
        runs: summaryRows,
      },
      null,
      2
    )
  )
  console.log(`Wrote summary to ${SUMMARY_PATH}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
