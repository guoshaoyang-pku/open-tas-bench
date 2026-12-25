import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  COMMIT_SHA,
  FIXED_DT,
  GAME_ID,
  TICK_RATE_HZ,
  createEngine,
  hashActions,
  hashState,
  keysToActionToken,
  loadUpstream,
  verifyDoubleRun,
  type ActionToken,
  type RunResult,
} from './adapter.ts'
import { runTasV2Sync, type TasV2Params } from './tas_v2.ts'

// Quick check + action-level per-wave greedy polisher:
// Given a verified 3/3 0-death fast replay JSON, tries:
// 1. Replacing trailing 'F' / idle frames before each wave clear (rarely needed)
// 2. Trying slight local jitter of trigger/direction in the 120 frames right before
//    each wave clear (and in general sliding windows) using exact Engine replay
//    and strictly accepting only 3/3 0-death improvements!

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

function evalActions(
  mods: Awaited<ReturnType<typeof loadUpstream>>,
  seed: number,
  actions: ActionToken[],
  maxFrames: number
): RunResult | null {
  const engine = createEngine(mods, 'classic')
  engine.startNewGame(seed)
  let lives = engine.lives
  let deaths = 0
  let prevWave = engine.level
  const waveClearTicks: Record<string, number> = {}
  let prevPu = engine.player.activePowerUps?.size ?? 0
  let puCount = 0
  let frames = 0
  let endReason = 'actions_exhausted'
  const limit = Math.min(actions.length, maxFrames)

  for (let i = 0; i < limit; i++) {
    if (engine.mode !== 'playing') {
      endReason = engine.mode === 'gameover' ? 'game_over' : `mode_${engine.mode}`
      break
    }
    const tok = actions[i]
    const keys: Set<string> = engine.keys
    keys.clear()
    if (tok && tok !== '.') {
      for (let c = 0; c < tok.length; c++) {
        const ch = tok[c]
        if (ch === 'L') keys.add('ArrowLeft')
        else if (ch === 'R') keys.add('ArrowRight')
        else if (ch === 'U') keys.add('ArrowUp')
        else if (ch === 'D') keys.add('ArrowDown')
        else if (ch === 'F') keys.add('Space')
      }
    }
    engine.tick(FIXED_DT)
    frames = i + 1
    if (engine.lives < lives) {
      deaths += lives - engine.lives
      return null
    }
    lives = engine.lives
    const curPu = engine.player.activePowerUps?.size ?? 0
    if (curPu > prevPu) puCount += curPu - prevPu
    prevPu = curPu
    if (engine.level > prevWave) {
      for (let w = prevWave; w < engine.level; w++) waveClearTicks[String(w)] = frames
      prevWave = engine.level
      if (engine.level - 1 >= 3) {
        endReason = 'target_waves_cleared'
        break
      }
    }
  }
  const wavesCleared = Math.max(0, engine.level - 1)
  if (wavesCleared < 3 || deaths > 0) return null
  const used = actions.slice(0, frames)
  return {
    seed,
    gameMode: 'classic',
    targetWaves: 3,
    maxFrames: limit,
    actions: used,
    framesOrMoves: frames,
    score: engine.score,
    wavesCleared,
    waveReached: engine.level,
    waveClearTicks,
    livesRemaining: engine.lives,
    deaths,
    shotsFired: engine.player.shotsFired ?? 0,
    solved: true,
    endReason,
    determinismHash: hashState(engine),
    actionsSha256: hashActions(used),
    gameOver: false,
    powerUpsCollected: puCount,
  }
}

async function main() {
  const inFile = argVal('in', '')
  const outFile = argVal('out', inFile)
  const trials = Number(argVal('trials', '160'))
  if (!inFile || !existsSync(inFile)) {
    throw new Error('Usage: tsx polish_v2.ts --in <file.json> --out <file.json> [--trials 160]')
  }

  const mods = await loadUpstream()
  const sub = JSON.parse(readFileSync(inFile, 'utf8'))
  const seed: number = sub.rng_seed
  let best: RunResult = evalActions(mods, seed, sub.actions, sub.frames_or_moves)!
  if (!best) throw new Error(`Input ${inFile} failed initial 3/3 0-death replay`)
  console.log(`[polish start s=${seed}] frames=${best.framesOrMoves} score=${best.score} w=${JSON.stringify(best.waveClearTicks)}`)

  const rng = makeRng(seed * 7919 + 4242)
  const t0 = performance.now()

  // Targeted mutations on action tokens (toggle F, nudge L/R, or insert/delete 1-4 frames)
  const dirTokens = ['.', 'L', 'R', 'U', 'D', 'LU', 'RU', 'LD', 'RD']
  const wTicks = () => Object.values(best.waveClearTicks).sort((a, b) => a - b)

  for (let t = 0; t < trials; t++) {
    const wt = wTicks()
    const cand = best.actions.slice()
    const mode = rng()
    // Focus heavily on the 250 frames before each wave clear (or anywhere in the run)
    let pos: number
    if (rng() < 0.72 && wt.length > 0) {
      const anchor = wt[Math.floor(rng() * wt.length)]
      pos = Math.max(0, Math.min(cand.length - 10, anchor - Math.floor(rng() * 260) - 5))
    } else {
      pos = Math.floor(rng() * Math.max(1, cand.length - 10))
    }

    if (mode < 0.45) {
      // Delete 1..6 frames at pos (shifts later inputs earlier)
      const del = 1 + Math.floor(rng() * 6)
      cand.splice(pos, del)
    } else if (mode < 0.75) {
      // Toggle F on a short window (1..8 frames)
      const len = 1 + Math.floor(rng() * 8)
      for (let i = pos; i < Math.min(cand.length, pos + len); i++) {
        const tok = cand[i] === '.' ? '' : cand[i]
        cand[i] = tok.includes('F') ? (tok.replace('F', '') || '.') : `${tok}F`
      }
    } else {
      // Replace direction on 1..6 frames keeping F
      const len = 1 + Math.floor(rng() * 6)
      const d = dirTokens[Math.floor(rng() * dirTokens.length)]
      for (let i = pos; i < Math.min(cand.length, pos + len); i++) {
        const hasF = cand[i].includes('F')
        cand[i] = hasF ? (d === '.' ? 'F' : `${d}F`) : d
      }
    }

    const r = evalActions(mods, seed, cand, best.framesOrMoves)
    if (r && (r.framesOrMoves < best.framesOrMoves || (r.framesOrMoves === best.framesOrMoves && r.score > best.score))) {
      const df = r.framesOrMoves - best.framesOrMoves
      best = r
      console.log(`  [polish #${t + 1}/${trials} NEW BEST] frames=${best.framesOrMoves} (${df}f) score=${best.score} w=${JSON.stringify(best.waveClearTicks)}`)
    }
  }

  verifyDoubleRun(mods, best)
  const elapsed = (performance.now() - t0) / 1000
  const { score: _s, ...rest } = sub
  const outSub = {
    ...rest,
    actions: best.actions,
    final_score: best.score,
    frames_or_moves: best.framesOrMoves,
    determinism_hash: best.determinismHash,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `${sub.notes ?? ''} | polished(${trials} trials, ${elapsed.toFixed(1)}s)`.trim(),
    extra: {
      ...sub.extra,
      waves_cleared: best.wavesCleared,
      wave_reached: best.waveReached,
      wave_clear_ticks: best.waveClearTicks,
      deaths: best.deaths,
      lives_remaining: best.livesRemaining,
      shots_fired: best.shotsFired,
      powerups_collected: best.powerUpsCollected,
      actions_sha256: best.actionsSha256,
    },
  }
  writeFileSync(outFile, JSON.stringify(outSub, null, 2))
  console.log(`[polish DONE s=${seed}] frames=${best.framesOrMoves} score=${best.score} hash=${best.determinismHash} actions_sha256=${best.actionsSha256} (${elapsed.toFixed(1)}s) -> ${outFile}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
