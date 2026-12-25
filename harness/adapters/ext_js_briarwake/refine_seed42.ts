import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { COMMIT_SHA, GAME_ID, TICK_RATE_HZ, loadUpstream, verifyDoubleRun, type RunResult } from './adapter.ts'
import { runSolver, type TasParams } from './solvers.ts'

const SEED = 42
const TARGET_WAVES = 3
const MAX_FRAMES = 18000
const OUT_FILE = '/tmp/open-tas-ext-batch38-work/runs/ext_js_briarwake_tas_optimal_seed42.json'
const SUMMARY_FILE = '/tmp/open-tas-ext-batch38-work/ext_js_briarwake/summary.json'

function makeRng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function rankRun(r: RunResult): number {
  const clearScore = r.wavesCleared >= TARGET_WAVES ? 1e9 : r.wavesCleared * 1e7
  const deathPenalty = r.deaths * 5e7
  const timeScore = r.wavesCleared >= TARGET_WAVES ? (MAX_FRAMES - r.framesOrMoves) * 500 : -r.framesOrMoves
  return clearScore - deathPenalty + timeScore + r.score
}

async function main() {
  const mods = await loadUpstream()
  const summary = JSON.parse(readFileSync(SUMMARY_FILE, 'utf8'))
  const row42 = summary.runs.find((r: any) => r.seed === 42)
  const center: TasParams = row42.tas_optimal.solver_params
  const rng = makeRng(420099)

  let bestRun: RunResult | null = null
  let bestParams: TasParams = center
  let bestRank =
    (row42.tas_optimal.waves_cleared >= TARGET_WAVES ? 1e9 : row42.tas_optimal.waves_cleared * 1e7) -
    row42.tas_optimal.deaths * 5e7 +
    (row42.tas_optimal.waves_cleared >= TARGET_WAVES ? (MAX_FRAMES - row42.tas_optimal.frames_or_moves) * 500 : -row42.tas_optimal.frames_or_moves) +
    row42.tas_optimal.score

  console.log(`Starting refinement from seed=42 waves=${row42.tas_optimal.waves_cleared}/3 deaths=${row42.tas_optimal.deaths} frames=${row42.tas_optimal.frames_or_moves} score=${row42.tas_optimal.score}`)
  const t0 = performance.now()

  const N = 24
  for (let i = 0; i < N; i++) {
    const jitter = (v: number, scale: number, min: number, max: number) =>
      Math.max(min, Math.min(max, v + (rng() * 2 - 1) * scale))
    const p: TasParams = {
      lookaheadSec: jitter(center.lookaheadSec, 0.14, 0.25, 0.72),
      safePadX: jitter(center.safePadX, 4.5, 8, 22),
      safePadY: jitter(center.safePadY, 5.0, 9, 25),
      threatWeight: jitter(center.threatWeight, 70, 80, 350),
      targetRowPref: jitter(center.targetRowPref, 0.22, 0.12, 0.92),
      aimWeight: jitter(center.aimWeight, 0.65, 0.8, 3.0),
      powerUpWeight: jitter(center.powerUpWeight, 0.8, 0.4, 3.2),
      spiderPriorityDist: jitter(center.spiderPriorityDist, 50, 70, 250),
      leadScale: jitter(center.leadScale, 0.3, 0.5, 1.5),
      mushroomClearWeight: jitter(center.mushroomClearWeight, 0.4, 0, 1.4),
      edgeAvoidWeight: jitter(center.edgeAvoidWeight, 0.12, 0, 0.5),
      ufoPriority: jitter(center.ufoPriority, 0.5, 0.2, 2.0),
      cornerEscapeMargin: jitter(center.cornerEscapeMargin, 10, 12, 42),
    }
    const r = await runSolver({ seed: SEED, solver: 'tas_optimal', params: p, gameMode: 'classic', targetWaves: TARGET_WAVES, maxFrames: MAX_FRAMES })
    const rk = rankRun(r)
    if (rk > bestRank) {
      bestRank = rk
      bestRun = r
      bestParams = p
      console.log(`  [refine ${i+1}/${N} NEW BEST] waves=${r.wavesCleared}/3 deaths=${r.deaths} frames=${r.framesOrMoves} score=${r.score} end=${r.endReason}`)
    }
  }

  const elapsed = (performance.now() - t0) / 1000
  if (!bestRun) {
    console.log(`No improvement over existing seed=42 run (${elapsed.toFixed(1)}s)`)
    return
  }

  verifyDoubleRun(mods, bestRun)
  const sub = {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `classic_${TARGET_WAVES}waves_0death_fast`,
    rng_seed: bestRun.seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: bestRun.actions,
    score: bestRun.score,
    frames_or_moves: bestRun.framesOrMoves,
    metric_label: 'Score (higher is better; target 3 waves cleared, fastest clear, 0 deaths)',
    higher_is_better: true,
    determinism_hash: bestRun.determinismHash,
    agent_id: 'tas_optimal',
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `waves_cleared=${bestRun.wavesCleared}/${bestRun.targetWaves}, deaths=${bestRun.deaths}, lives=${bestRun.livesRemaining}, shots=${bestRun.shotsFired}, powerups=${bestRun.powerUpsCollected}, end_reason=${bestRun.endReason}`,
    extra: {
      agent_tier: 'tas',
      game_mode: bestRun.gameMode,
      target_waves: bestRun.targetWaves,
      solved: bestRun.solved,
      end_reason: bestRun.endReason,
      game_over: bestRun.gameOver,
      waves_cleared: bestRun.wavesCleared,
      wave_reached: bestRun.waveReached,
      wave_clear_ticks: bestRun.waveClearTicks,
      deaths: bestRun.deaths,
      lives_remaining: bestRun.livesRemaining,
      shots_fired: bestRun.shotsFired,
      powerups_collected: bestRun.powerUpsCollected,
      actions_sha256: bestRun.actionsSha256,
      solve_elapsed_sec: Number((row42.tas_optimal.solve_elapsed_sec + elapsed).toFixed(3)),
      solver_params: bestParams,
    },
  }
  writeFileSync(OUT_FILE, JSON.stringify(sub, null, 2))
  row42.tas_optimal = {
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
    solve_elapsed_sec: Number((row42.tas_optimal.solve_elapsed_sec + elapsed).toFixed(3)),
    candidates_evaluated: row42.tas_optimal.candidates_evaluated + N,
    solver_params: bestParams,
    file: path.basename(OUT_FILE),
  }
  row42.deltas = {
    waves_cleared: bestRun.wavesCleared - row42.baseline.waves_cleared,
    deaths: bestRun.deaths - row42.baseline.deaths,
    frames_or_moves: bestRun.framesOrMoves - row42.baseline.frames_or_moves,
    score: bestRun.score - row42.baseline.score,
  }
  writeFileSync(SUMMARY_FILE, JSON.stringify(summary, null, 2))
  console.log(`Updated seed=42 run and summary.json! (${elapsed.toFixed(1)}s)`)
}

main().catch((err) => { console.error(err); process.exit(1) })
