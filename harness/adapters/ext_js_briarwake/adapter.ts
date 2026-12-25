import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const GAME_ID = 'ext_js_briarwake'
export const COMMIT_SHA = 'c47bf1cc'
export const TICK_RATE_HZ = 60
export const FIXED_DT = 1 / TICK_RATE_HZ

export type ActionToken = string

export interface RunResult {
  seed: number
  gameMode: 'classic' | 'enhanced'
  targetWaves: number
  maxFrames: number
  actions: ActionToken[]
  framesOrMoves: number
  score: number
  wavesCleared: number
  waveReached: number
  waveClearTicks: Record<string, number>
  livesRemaining: number
  deaths: number
  shotsFired: number
  solved: boolean
  endReason: string
  determinismHash: string
  actionsSha256: string
  gameOver: boolean
  powerUpsCollected: number
}

const DEFAULT_UPSTREAM =
  process.env.BRIARWAKE_ROOT ?? '/tmp/open-tas-ext-batch38/forbiddenlink__briarwake'

let cachedModules: {
  Engine: any
  installFakeDom: (opts?: { testHarness?: boolean }) => void
  fakeCanvas: (w?: number, h?: number) => any
  GRID: { CELL: number; COLS: number; ROWS: number; PLAYER_ROWS: number }
} | null = null

export async function loadUpstream(upstreamRoot = DEFAULT_UPSTREAM) {
  if (cachedModules) return cachedModules
  const fakeDomUrl = pathToFileURL(path.join(upstreamRoot, 'tests/helpers/fakeDom.ts')).href
  const engineUrl = pathToFileURL(path.join(upstreamRoot, 'src/game/Engine.ts')).href
  const configUrl = pathToFileURL(path.join(upstreamRoot, 'src/game/GameConfig.ts')).href
  const { installFakeDom, fakeCanvas } = await import(fakeDomUrl)
  installFakeDom({ testHarness: true })
  const { Engine } = await import(engineUrl)
  const { GRID } = await import(configUrl)
  cachedModules = { Engine, installFakeDom, fakeCanvas, GRID }
  return cachedModules
}

export function createEngine(
  mods: Awaited<ReturnType<typeof loadUpstream>>,
  gameMode: 'classic' | 'enhanced' = 'classic'
) {
  const engine = new mods.Engine(mods.fakeCanvas(800, 592), 800, 592)
  engine.updateSettings({ ...engine.settings, gameMode })
  return engine
}

export function applyActionToken(keys: Set<string>, token: ActionToken): void {
  keys.clear()
  if (!token || token === '.') return
  for (let i = 0; i < token.length; i++) {
    const ch = token[i]
    if (ch === 'L') keys.add('ArrowLeft')
    else if (ch === 'R') keys.add('ArrowRight')
    else if (ch === 'U') keys.add('ArrowUp')
    else if (ch === 'D') keys.add('ArrowDown')
    else if (ch === 'F') keys.add('Space')
  }
}

export function keysToActionToken(keys: Set<string>): ActionToken {
  let out = ''
  if (keys.has('ArrowLeft')) out += 'L'
  if (keys.has('ArrowRight')) out += 'R'
  if (keys.has('ArrowUp')) out += 'U'
  if (keys.has('ArrowDown')) out += 'D'
  if (keys.has('Space')) out += 'F'
  return out || '.'
}

export function roundNum(v: number): number {
  return Math.round(v * 1e4) / 1e4
}

export function canonicalStateSnapshot(e: any) {
  const mush: string[] = []
  const cells = e.grid?.cells ?? []
  for (let i = 0; i < cells.length; i++) {
    const m = cells[i]
    if (m) {
      mush.push(
        `${m.c},${m.r}:${m.hp}${m.poisoned ? 'p' : ''}${m.reflective ? 'r' : ''}${m.psychedelic ? 'y' : ''}`
      )
    }
  }
  const activePowerUps = [...(e.player?.activePowerUps?.entries?.() ?? [])]
    .sort((a: [string, number], b: [string, number]) => a[0].localeCompare(b[0]))
    .map(([k, v]: [string, number]) => [k, roundNum(v)])

  const activeBullets = (e.player?.bullets ?? [])
    .filter((b: any) => b.active)
    .map((b: any) => [roundNum(b.x), roundNum(b.y), roundNum(b.vx), roundNum(b.vy), b.isGuided ? 1 : 0])

  const centipedes = (e.centipedes ?? []).map((c: any) =>
    (c.segments ?? []).map((s: any) => [s.c, s.r, s.dir, s.head ? 1 : 0])
  )

  const spiders = (e.spiders ?? []).map((s: any) => [roundNum(s.x), roundNum(s.y), roundNum(s.vx ?? 0), roundNum(s.vy ?? 0)])
  const fleas = (e.fleas ?? []).map((f: any) => [roundNum(f.x), roundNum(f.y), roundNum(f.vy ?? 0)])
  const skitters = (e.skitters ?? []).map((s: any) => [roundNum(s.x), roundNum(s.y), roundNum(s.vx ?? 0)])
  const ufos = (e.ufos ?? []).map((u: any) => [roundNum(u.x), roundNum(u.y), roundNum(u.vx ?? 0)])
  const powerUps = (e.powerUps ?? []).map((p: any) => [p.type, roundNum(p.x), roundNum(p.y)])
  const fallingMushrooms = (e.fallingMushrooms ?? [])
    .filter((m: any) => m.active)
    .map((m: any) => [roundNum(m.x), roundNum(m.y), roundNum(m.vy ?? 0)])
  const reflectedBullets = (e.reflectedBullets ?? [])
    .filter((b: any) => b.active)
    .map((b: any) => [roundNum(b.x), roundNum(b.y), roundNum(b.vy ?? 0)])

  return {
    mode: e.mode,
    level: e.level,
    score: e.score,
    lives: e.lives,
    sidebarBonus: e.sidebarBonus,
    player: {
      x: roundNum(e.player.x),
      y: roundNum(e.player.y),
      alive: !!e.player.alive,
      shotsFired: e.player.shotsFired ?? 0,
      activePowerUps,
    },
    activeBullets,
    centipedes,
    spiders,
    fleas,
    skitters,
    ufos,
    powerUps,
    fallingMushrooms,
    reflectedBullets,
    mush,
  }
}

export function sha256Hex(data: string): string {
  return 'sha256:' + createHash('sha256').update(data).digest('hex')
}

export function hashActions(actions: ActionToken[]): string {
  return sha256Hex(JSON.stringify(actions))
}

export function hashState(e: any): string {
  return sha256Hex(JSON.stringify(canonicalStateSnapshot(e)))
}

export function replayActions(
  mods: Awaited<ReturnType<typeof loadUpstream>>,
  seed: number,
  actions: ActionToken[],
  options: {
    gameMode?: 'classic' | 'enhanced'
    targetWaves?: number
  } = {}
): RunResult {
  const gameMode = options.gameMode ?? 'classic'
  const targetWaves = options.targetWaves ?? 3
  const engine = createEngine(mods, gameMode)
  engine.startNewGame(seed)

  let lives = engine.lives
  let deaths = 0
  let prevWave = engine.level
  const waveClearTicks: Record<string, number> = {}
  let prevPowerUpCount = engine.player.activePowerUps?.size ?? 0
  let powerUpsCollected = 0
  let frames = 0
  let endReason = 'actions_exhausted'

  for (let i = 0; i < actions.length; i++) {
    if (engine.mode !== 'playing') {
      endReason = engine.mode === 'gameover' ? 'game_over' : `mode_${engine.mode}`
      break
    }
    applyActionToken(engine.keys, actions[i])
    engine.tick(FIXED_DT)
    frames++

    if (engine.lives < lives) {
      deaths += lives - engine.lives
    }
    lives = engine.lives

    const curPuCount = engine.player.activePowerUps?.size ?? 0
    if (curPuCount > prevPowerUpCount) {
      powerUpsCollected += curPuCount - prevPowerUpCount
    }
    prevPowerUpCount = curPuCount

    if (engine.level > prevWave) {
      for (let w = prevWave; w < engine.level; w++) {
        waveClearTicks[String(w)] = frames
      }
      prevWave = engine.level
      if (engine.level - 1 >= targetWaves) {
        endReason = 'target_waves_cleared'
        break
      }
    }
  }

  const wavesCleared = Math.max(0, engine.level - 1)
  return {
    seed,
    gameMode,
    targetWaves,
    maxFrames: actions.length,
    actions: actions.slice(0, frames),
    framesOrMoves: frames,
    score: engine.score,
    wavesCleared,
    waveReached: engine.level,
    waveClearTicks,
    livesRemaining: engine.lives,
    deaths,
    shotsFired: engine.player.shotsFired ?? 0,
    solved: wavesCleared >= targetWaves && deaths === 0,
    endReason,
    determinismHash: hashState(engine),
    actionsSha256: hashActions(actions.slice(0, frames)),
    gameOver: engine.mode === 'gameover',
    powerUpsCollected,
  }
}

export function verifyDoubleRun(
  mods: Awaited<ReturnType<typeof loadUpstream>>,
  run: RunResult
): boolean {
  const r1 = replayActions(mods, run.seed, run.actions, {
    gameMode: run.gameMode,
    targetWaves: run.targetWaves,
  })
  const r2 = replayActions(mods, run.seed, run.actions, {
    gameMode: run.gameMode,
    targetWaves: run.targetWaves,
  })
  const ok =
    r1.determinismHash === r2.determinismHash &&
    r1.determinismHash === run.determinismHash &&
    r1.actionsSha256 === r2.actionsSha256 &&
    r1.actionsSha256 === run.actionsSha256 &&
    r1.score === r2.score &&
    r1.score === run.score &&
    r1.framesOrMoves === r2.framesOrMoves &&
    r1.framesOrMoves === run.framesOrMoves &&
    r1.deaths === r2.deaths &&
    r1.wavesCleared === r2.wavesCleared
  if (!ok) {
    throw new Error(
      `Double-run determinism mismatch for seed=${run.seed}: ` +
        `h1=${r1.determinismHash} h2=${r2.determinismHash} run=${run.determinismHash} ` +
        `s1=${r1.score} s2=${r2.score} sRun=${run.score} ` +
        `f1=${r1.framesOrMoves} f2=${r2.framesOrMoves} fRun=${run.framesOrMoves}`
    )
  }
  return true
}

// Direct CLI replay verifier
async function mainCli() {
  const args = process.argv.slice(2)
  const replayIdx = args.indexOf('--replay')
  if (replayIdx === -1) return
  const filePath = args[replayIdx + 1]
  if (!filePath) throw new Error('Usage: tsx adapter.ts --replay <submission.json>')
  const sub = JSON.parse(readFileSync(filePath, 'utf8'))
  const mods = await loadUpstream()
  const r = replayActions(mods, sub.rng_seed, sub.actions, {
    gameMode: sub.extra?.game_mode ?? 'classic',
    targetWaves: sub.extra?.target_waves ?? 3,
  })
  const ok =
    r.determinismHash === sub.determinism_hash &&
    r.actionsSha256 === sub.extra?.actions_sha256 &&
    r.score === sub.score &&
    r.framesOrMoves === sub.frames_or_moves
  console.log(JSON.stringify({ filePath, ok, replay: { score: r.score, frames: r.framesOrMoves, hash: r.determinismHash, waves: r.wavesCleared, deaths: r.deaths } }, null, 2))
  if (!ok) process.exit(1)
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('adapter.ts')) {
  mainCli().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
