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
import { BASE_V2_PARAMS, runTasV2Sync, type TasV2Params } from './tas_v2.ts'

const TARGET_WAVES = 3
const LEVEL_ID = `classic_${TARGET_WAVES}waves_0death_fast`

function argVal(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`)
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback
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

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function sampleRandom(rng: () => number): TasV2Params {
  return {
    lookaheadSec: 0.20 + rng() * 0.45,
    safePadX: 6 + rng() * 14,
    safePadY: 6 + rng() * 16,
    threatWeight: 80 + rng() * 260,
    targetRowPref: rng() * 0.95,
    aimWeight: 0.8 + rng() * 3.4,
    vertWeight: 0.15 + rng() * 2.2,
    powerUpWeight: rng() < 0.2 ? 0 : rng() * 3.2,
    powerUpMinY: 180 + rng() * 150,
    spiderPriorityDist: rng() < 0.25 ? 0 : 60 + rng() * 180,
    fleaPriorityDist: rng() < 0.25 ? 0 : 40 + rng() * 110,
    skitterEnabled: rng() < 0.4 ? 1 : 0,
    leadScale: 0.25 + rng() * 1.25,
    mushroomClearWeight: rng() * 1.8,
    edgeAvoidWeight: rng() * 0.35,
    ufoPriority: rng() < 0.4 ? 0 : 0.4 + rng() * 1.5,
    cornerEscapeMargin: 8 + rng() * 30,
    headBonus: -10 + rng() * 120,
    lowRowWeight: 4 + rng() * 30,
    distPenalty: 0.05 + rng() * 0.9,
    fireMode: Math.floor(rng() * 3),
    fireHitPad: 6 + rng() * 10,
    mushShootRows: 2 + Math.floor(rng() * 22),
    panicRow: 14 + Math.floor(rng() * 8),
    dodgeCentMult: 0.8 + rng() * 1.2,
    spiderDodgeOnlyWhenNear: rng() < 0.3 ? 1 : 0,
  }
}

function mutate(center: TasV2Params, rng: () => number, scale = 1.0): TasV2Params {
  const j = (v: number, s: number, lo: number, hi: number) => clamp(v + (rng() * 2 - 1) * s * scale, lo, hi)
  return {
    lookaheadSec: j(center.lookaheadSec, 0.10, 0.18, 0.70),
    safePadX: j(center.safePadX, 3.0, 5, 22),
    safePadY: j(center.safePadY, 3.5, 5, 24),
    threatWeight: j(center.threatWeight, 55, 60, 380),
    targetRowPref: j(center.targetRowPref, 0.18, 0, 1),
    aimWeight: j(center.aimWeight, 0.6, 0.6, 4.8),
    vertWeight: j(center.vertWeight, 0.45, 0.1, 3.0),
    powerUpWeight: j(center.powerUpWeight, 0.7, 0, 4.0),
    powerUpMinY: j(center.powerUpMinY, 40, 150, 360),
    spiderPriorityDist: j(center.spiderPriorityDist, 45, 0, 260),
    fleaPriorityDist: j(center.fleaPriorityDist, 30, 0, 180),
    skitterEnabled: rng() < 0.1 ? (center.skitterEnabled > 0.5 ? 0 : 1) : center.skitterEnabled,
    leadScale: j(center.leadScale, 0.25, 0.1, 1.7),
    mushroomClearWeight: j(center.mushroomClearWeight, 0.4, 0, 2.2),
    edgeAvoidWeight: j(center.edgeAvoidWeight, 0.08, 0, 0.5),
    ufoPriority: j(center.ufoPriority, 0.35, 0, 2.2),
    cornerEscapeMargin: j(center.cornerEscapeMargin, 7, 6, 42),
    headBonus: j(center.headBonus, 25, -20, 150),
    lowRowWeight: j(center.lowRowWeight, 6, 0, 40),
    distPenalty: j(center.distPenalty, 0.18, 0, 1.4),
    fireMode: rng() < 0.15 ? Math.floor(rng() * 3) : center.fireMode,
    fireHitPad: j(center.fireHitPad, 2.5, 4, 18),
    mushShootRows: Math.round(j(center.mushShootRows, 5, 1, 24)),
    panicRow: Math.round(j(center.panicRow, 2, 12, 23)),
    dodgeCentMult: j(center.dodgeCentMult, 0.25, 0.6, 2.5),
    spiderDodgeOnlyWhenNear: rng() < 0.1 ? (center.spiderDodgeOnlyWhenNear > 0.5 ? 0 : 1) : center.spiderDodgeOnlyWhenNear,
  }
}

function isBetter(
  cand: RunResult,
  bestFrames: number,
  bestScore: number,
  mode: 'speed' | 'score'
): boolean {
  if (cand.wavesCleared < TARGET_WAVES || cand.deaths > 0) return false
  if (mode === 'speed') {
    if (cand.framesOrMoves < bestFrames) return true
    if (cand.framesOrMoves === bestFrames && cand.score > bestScore) return true
    return false
  } else {
    if (cand.score > bestScore) return true
    if (cand.score === bestScore && cand.framesOrMoves < bestFrames) return true
    return false
  }
}

function toSubmissionJson(
  r: RunResult,
  agentId: string,
  solveElapsedSec: number,
  candidatesEvaluated: number,
  solverParams: TasV2Params,
  objective: string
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
    notes: `v2 ${objective}: waves_cleared=${r.wavesCleared}/${r.targetWaves}, deaths=${r.deaths}, lives=${r.livesRemaining}, shots=${r.shotsFired}, powerups=${r.powerUpsCollected}, end_reason=${r.endReason}`,
    extra: {
      agent_tier: 'tas',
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
      candidates_evaluated: candidatesEvaluated,
      objective,
      solver_params: solverParams,
    },
  }
}

async function main() {
  const seed = Number(argVal('seed', '42'))
  const mode = argVal('mode', 'speed') as 'speed' | 'score'
  const globalCands = Number(argVal('cands', '80'))
  const rounds = Number(argVal('rounds', '3'))
  const perRound = Number(argVal('per-round', '32'))
  const rngSeed = Number(argVal('rng-seed', String(seed * 10007 + 2026)))
  const outFile = argVal('out', `/tmp/open-tas-ext-batch38-work/runs/v2_w_${seed}_${mode}_${rngSeed}.json`)
  const maxFramesCap = Number(argVal('max-frames', mode === 'speed' ? '4500' : '6000'))
  const agentId = argVal('agent-id', mode === 'speed' ? 'tas_v2_fast' : 'tas_v2_score')

  const mods = await loadUpstream()
  const rng = makeRng(rngSeed)
  const t0 = performance.now()

  const seedsList: TasV2Params[] = [
    BASE_V2_PARAMS,
    { ...BASE_V2_PARAMS, targetRowPref: 0.0, fireMode: 2, spiderPriorityDist: 0, fleaPriorityDist: 0, powerUpWeight: 0 },
    { ...BASE_V2_PARAMS, targetRowPref: 0.0, fireMode: 1, spiderPriorityDist: 80, headBonus: 80 },
    { ...BASE_V2_PARAMS, targetRowPref: 0.05, fireMode: 0, spiderPriorityDist: 0, fleaPriorityDist: 0, powerUpWeight: 0.8 },
    { ...BASE_V2_PARAMS, targetRowPref: 0.15, fireMode: 1, spiderPriorityDist: 140, powerUpWeight: 2.5 },
    { ...BASE_V2_PARAMS, targetRowPref: 0.35, fireMode: 1, spiderPriorityDist: 120, headBonus: 60 },
    { ...BASE_V2_PARAMS, targetRowPref: 0.0, fireMode: 2, fireHitPad: 8, mushShootRows: 6, headBonus: 90, lowRowWeight: 10 },
    { ...BASE_V2_PARAMS, targetRowPref: 0.0, fireMode: 1, fireHitPad: 12, mushShootRows: 18, headBonus: 10, lowRowWeight: 26 },
  ]

  let bestFrames = Infinity
  let bestScore = -1
  let bestParams: TasV2Params = BASE_V2_PARAMS
  let bestFound = false
  let evaluated = 0
  const elites: { frames: number; score: number; params: TasV2Params }[] = []

  const consider = (p: TasV2Params) => {
    const cap = mode === 'speed' && bestFound ? Math.min(maxFramesCap, bestFrames) : maxFramesCap
    const r = runTasV2Sync(mods, seed, p, cap, true, false)
    evaluated++
    if (!r || r.wavesCleared < TARGET_WAVES || r.deaths > 0) return
    elites.push({ frames: r.framesOrMoves, score: r.score, params: p })
    if (isBetter(r, bestFrames, bestScore, mode)) {
      bestFrames = r.framesOrMoves
      bestScore = r.score
      bestParams = p
      bestFound = true
      console.log(`[s=${seed} ${mode} r=${rngSeed} #${evaluated}] NEW BEST frames=${r.framesOrMoves} score=${r.score} w=${JSON.stringify(r.waveClearTicks)} shots=${r.shotsFired} pu=${r.powerUpsCollected}`)
    }
  }

  for (let i = 0; i < Math.min(seedsList.length, globalCands); i++) consider(seedsList[i])
  for (let i = seedsList.length; i < globalCands; i++) consider(sampleRandom(rng))

  for (let rd = 0; rd < rounds; rd++) {
    if (elites.length === 0) break
    elites.sort((a, b) =>
      mode === 'speed' ? (a.frames - b.frames || b.score - a.score) : (b.score - a.score || a.frames - b.frames)
    )
    const topK = elites.slice(0, Math.min(6, elites.length))
    const scale = Math.pow(0.62, rd)
    for (let i = 0; i < perRound; i++) {
      const parent = topK[i % topK.length].params
      consider(mutate(parent, rng, scale))
    }
  }

  const elapsed = (performance.now() - t0) / 1000
  if (!bestFound) {
    console.log(`[s=${seed} ${mode} r=${rngSeed}] NO 3/3 0-death solution found in ${evaluated} evals (${elapsed.toFixed(1)}s)`)
    process.exit(0)
  }

  const fullRun = runTasV2Sync(mods, seed, bestParams, maxFramesCap, false, true)!
  verifyDoubleRun(mods, fullRun)

  const sub = toSubmissionJson(fullRun, agentId, elapsed, evaluated, bestParams, mode)
  writeFileSync(outFile, JSON.stringify(sub, null, 2))
  console.log(
    `[DONE s=${seed} ${mode} r=${rngSeed}] frames=${fullRun.framesOrMoves} score=${fullRun.score} ` +
      `deaths=${fullRun.deaths} waves=${fullRun.wavesCleared}/3 shots=${fullRun.shotsFired} pu=${fullRun.powerUpsCollected} ` +
      `hash=${fullRun.determinismHash} actions_sha256=${fullRun.actionsSha256} evals=${evaluated} elapsed=${elapsed.toFixed(1)}s -> ${outFile}`
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
