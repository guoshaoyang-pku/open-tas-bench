import {
  FIXED_DT,
  createEngine,
  hashActions,
  hashState,
  keysToActionToken,
  loadUpstream,
  type ActionToken,
  type RunResult,
} from './adapter.ts'

type Box = { x: number; y: number; w: number; h: number }
type Mover = Box & { vx?: number; vy?: number }

export interface TasParams {
  lookaheadSec: number
  safePadX: number
  safePadY: number
  threatWeight: number
  targetRowPref: number // 0 = top of player zone, 1 = bottom of player zone
  aimWeight: number
  powerUpWeight: number
  spiderPriorityDist: number
  leadScale: number
  mushroomClearWeight: number
  edgeAvoidWeight: number
  ufoPriority: number
  cornerEscapeMargin: number
}

export const DEFAULT_TAS_PARAMS: TasParams = {
  lookaheadSec: 0.42,
  safePadX: 14,
  safePadY: 13,
  threatWeight: 180,
  targetRowPref: 0.72,
  aimWeight: 1.0,
  powerUpWeight: 1.5,
  spiderPriorityDist: 160,
  leadScale: 0.9,
  mushroomClearWeight: 0.35,
  edgeAvoidWeight: 0.15,
  ufoPriority: 1.1,
  cornerEscapeMargin: 28,
}

function threatsOf(engine: any): { box: Mover; kind: string }[] {
  const out: { box: Mover; kind: string }[] = []
  for (const s of engine.spiders) {
    out.push({ box: { x: s.x, y: s.y, w: s.w, h: s.h, vx: s.vx ?? 0, vy: s.vy ?? 0 }, kind: 'weaver' })
  }
  for (const f of engine.fleas) {
    out.push({ box: { x: f.x, y: f.y, w: f.w, h: f.h, vx: 0, vy: f.vy ?? 0 }, kind: 'dripper' })
  }
  for (const sk of engine.skitters) {
    out.push({ box: { x: sk.x, y: sk.y, w: sk.w, h: sk.h, vx: sk.vx ?? 0, vy: 0 }, kind: 'skitter' })
  }
  for (const m of engine.fallingMushrooms) {
    if (m.active) {
      out.push({ box: { x: m.x, y: m.y, w: 16, h: 16, vx: 0, vy: m.vy ?? 160 }, kind: 'falling_mushroom' })
    }
  }
  for (const b of engine.reflectedBullets) {
    if (b.active) {
      out.push({ box: { x: b.x - 2, y: b.y - 4, w: 4, h: 8, vx: 0, vy: b.vy ?? 400 }, kind: 'reflected_shot' })
    }
  }
  const centSpeedPx = (4.6 + Math.min(engine.level - 1, 10) * 0.4) * 16
  for (const cent of engine.centipedes) {
    for (const s of cent.segments) {
      const pos = cent.segmentPixel(s)
      const dir = s.dir >= 0 ? 1 : -1
      out.push({
        box: { x: pos.x, y: pos.y, w: 16, h: 16, vx: dir * centSpeedPx, vy: 0 },
        kind: 'thornworm',
      })
    }
  }
  return out
}

function gaps(p: Box, t: Mover, dt: number): { dx: number; dy: number; side: number } {
  const tx = t.x + (t.vx ?? 0) * dt
  const ty = t.y + (t.vy ?? 0) * dt
  const dx = Math.max(tx - (p.x + p.w), p.x - (tx + t.w))
  const dy = Math.max(ty - (p.y + p.h), p.y - (ty + t.h))
  return { dx, dy, side: tx + t.w / 2 >= p.x + p.w / 2 ? 1 : -1 }
}

// Faithful port of upstream tests/balance.sim.test.ts beginner bot
function steerBaseline(engine: any, fieldW: number): void {
  const keys: Set<string> = engine.keys
  keys.clear()
  keys.add('Space')
  const p = engine.player
  if (!p.alive) return
  const px = p.x + p.w / 2
  keys.add('ArrowDown')

  const LOOKAHEAD = 0.3
  let push = 0
  for (const { box } of threatsOf(engine)) {
    for (const dt of [0, LOOKAHEAD / 2, LOOKAHEAD]) {
      const g = gaps(p, box, dt)
      if (g.dx < 14 && g.dy < 12) {
        push -= g.side
        break
      }
    }
  }
  if (push !== 0) {
    let dir = push < 0 ? -1 : 1
    if (dir < 0 && px < 24) dir = 1
    if (dir > 0 && px > fieldW - 24) dir = -1
    keys.add(dir < 0 ? 'ArrowLeft' : 'ArrowRight')
    return
  }

  let target: number | null = null
  for (const s of engine.spiders) {
    if (s.y + s.h < p.y - 2) target = s.x + s.w / 2
  }
  if (target === null) {
    let lowest = -1
    for (const cent of engine.centipedes) {
      for (const s of cent.segments) {
        if (s.r > lowest) {
          lowest = s.r
          target = cent.segmentPixel(s).x + 8
        }
      }
    }
  }
  if (target === null) return
  if (target < px - 3) keys.add('ArrowLeft')
  else if (target > px + 3) keys.add('ArrowRight')
}

const DIRS: { dx: number; dy: number; keys: string[] }[] = [
  { dx: 0, dy: 0, keys: [] },
  { dx: -1, dy: 0, keys: ['ArrowLeft'] },
  { dx: 1, dy: 0, keys: ['ArrowRight'] },
  { dx: 0, dy: -1, keys: ['ArrowUp'] },
  { dx: 0, dy: 1, keys: ['ArrowDown'] },
  { dx: -1, dy: -1, keys: ['ArrowLeft', 'ArrowUp'] },
  { dx: 1, dy: -1, keys: ['ArrowRight', 'ArrowUp'] },
  { dx: -1, dy: 1, keys: ['ArrowLeft', 'ArrowDown'] },
  { dx: 1, dy: 1, keys: ['ArrowRight', 'ArrowDown'] },
]

function powerUpValue(type: string): number {
  if (type === 'house_cleaning') return 3.0
  if (type === 'machine_gun') return 2.8
  if (type === 'guided') return 2.6
  if (type === 'multiplier') return 2.5
  if (type === 'extra_man') return 2.2
  if (type === 'shield') return 2.0
  if (type === 'diamond') return 1.8
  if (type === 'lock') return 1.2
  return 1.0
}

function chooseTargetX(
  engine: any,
  p: Box,
  fieldW: number,
  params: TasParams
): { x: number; urgency: number } {
  const px = p.x + p.w / 2
  const py = p.y + p.h / 2
  const bulletSpeed = 432.4324

  // 1. Safe high-value falling power-up (Yummy / Bloom)
  let bestPu: { x: number; score: number } | null = null
  for (const pu of engine.powerUps ?? []) {
    if (pu.y > p.y + p.h + 4) continue
    const dist = Math.hypot(pu.x - px, pu.y - py)
    const val = powerUpValue(pu.type) * params.powerUpWeight * 120 - dist * 0.65
    if (pu.y >= 260 && val > (bestPu?.score ?? 20)) {
      bestPu = { x: Math.max(12, Math.min(fieldW - 12, pu.x)), score: val }
    }
  }
  if (bestPu) return { x: bestPu.x, urgency: 1.35 }

  // 2. Dangerous nearby spider (Orrin) overhead
  let bestSpider: { x: number; score: number } | null = null
  for (const s of engine.spiders) {
    if (s.y + s.h >= p.y + 6) continue
    const dist = Math.hypot(s.x + s.w / 2 - px, s.y + s.h / 2 - py)
    if (dist < params.spiderPriorityDist) {
      const tFlight = Math.max(0, (py - (s.y + s.h / 2)) / bulletSpeed) * params.leadScale
      const leadX = Math.max(8, Math.min(fieldW - 8, s.x + s.w / 2 + (s.vx ?? 0) * tFlight))
      const sc = 300 - dist
      if (sc > (bestSpider?.score ?? -Infinity)) bestSpider = { x: leadX, score: sc }
    }
  }
  if (bestSpider) return { x: bestSpider.x, urgency: 1.8 }

  // 3. Flea (Dripper) directly falling toward player band
  for (const f of engine.fleas) {
    if (f.y < p.y - 6 && f.y > 140) {
      const dx = Math.abs(f.x + f.w / 2 - px)
      if (dx < 95) {
        return { x: f.x + f.w / 2, urgency: 1.4 }
      }
    }
  }

  // 4. Skitter overhead
  for (const sk of engine.skitters) {
    if (sk.y + sk.h < p.y - 8) {
      const tFlight = Math.max(0, (py - sk.y) / bulletSpeed) * params.leadScale
      const leadX = Math.max(8, Math.min(fieldW - 8, sk.x + sk.w / 2 + (sk.vx ?? 0) * tFlight))
      return { x: leadX, urgency: 1.25 }
    }
  }

  // 5. Lowest centipede (Thornworm) segment with horizontal lead prediction
  const centSpeedPx = (4.6 + Math.min(engine.level - 1, 10) * 0.4) * 16
  let bestSeg: { x: number; score: number } | null = null
  const hasDiamond = engine.player?.activePowerUps?.has?.('diamond')
  for (const cent of engine.centipedes) {
    for (const s of cent.segments) {
      const pos = cent.segmentPixel(s)
      const cx = pos.x + 8
      const cy = pos.y + 8
      const tFlight = Math.max(0, (py - cy) / bulletSpeed) * params.leadScale
      const dir = s.dir >= 0 ? 1 : -1
      let predX = cx + dir * centSpeedPx * tFlight
      if (predX < 8) predX = 8 + (8 - predX)
      if (predX > fieldW - 8) predX = fieldW - 8 - (predX - (fieldW - 8))

      // Count blocking mushrooms directly above player x if no diamond powerup
      let mushPenalty = 0
      if (!hasDiamond) {
        const col = Math.max(0, Math.min(24, Math.floor(predX / 16)))
        for (let r = s.r + 1; r < 21; r++) {
          const m = engine.grid.get(col, r)
          if (m && m.hp > 0) mushPenalty += m.hp
        }
      }
      const headBonus = s.head ? 24 : 0
      const distPenalty = Math.abs(predX - px) * 0.22
      const sc = s.r * 16 + headBonus - distPenalty - mushPenalty * (1.8 - params.mushroomClearWeight)
      if (sc > (bestSeg?.score ?? -Infinity)) {
        bestSeg = { x: Math.max(8, Math.min(fieldW - 8, predX)), score: sc }
      }
    }
  }
  if (bestSeg) return { x: bestSeg.x, urgency: 1.0 }

  // 6. UFO / Ship bonus when no centipede left
  if (engine.ufos?.length > 0 && params.ufoPriority > 0) {
    const u = engine.ufos[0]
    const tFlight = Math.max(0, (py - u.y) / bulletSpeed) * params.leadScale
    return {
      x: Math.max(8, Math.min(fieldW - 8, u.x + u.w / 2 + (u.vx ?? 0) * tFlight)),
      urgency: params.ufoPriority,
    }
  }

  return { x: fieldW / 2, urgency: 0.4 }
}

function steerTas(engine: any, fieldW: number, fieldH: number, params: TasParams): void {
  const keys: Set<string> = engine.keys
  keys.clear()
  const p = engine.player
  if (!p.alive) return

  // Fire unless reflective mushroom is directly overhead at very close range with no shield
  const hasShield = p.activePowerUps?.has?.('shield')
  let dangerReflect = false
  if (!hasShield && engine.level >= 15) {
    const col = Math.max(0, Math.min(24, Math.floor((p.x + p.w / 2) / 16)))
    for (let r = 20; r >= 10; r--) {
      const m = engine.grid.get(col, r)
      if (m && m.reflective) {
        dangerReflect = true
        break
      }
    }
  }
  if (!dangerReflect) keys.add('Space')

  const zoneTop = fieldH - 4 * 16
  const zoneBottom = fieldH - p.h
  const targetY = zoneTop + (zoneBottom - zoneTop) * params.targetRowPref
  const target = chooseTargetX(engine, p, fieldW, params)
  const threats = threatsOf(engine)
  const stepDist = (p.speed ?? 243.24) * 0.085
  const horizons = [0, 0.06, 0.14, 0.24, params.lookaheadSec]

  let bestScore = -Infinity
  let bestKeys: string[] = []

  for (const d of DIRS) {
    const nx = Math.max(0, Math.min(fieldW - p.w, p.x + d.dx * stepDist))
    const ny = Math.max(zoneTop, Math.min(zoneBottom, p.y + d.dy * stepDist * 0.85))
    const cand: Box = { x: nx, y: ny, w: p.w, h: p.h }
    const cx = nx + p.w / 2
    const cy = ny + p.h / 2

    let sc = 0

    // Threat repulsion across horizons
    for (const { box, kind } of threats) {
      const isBullet = kind === 'reflected_shot'
      const isFastFall = kind === 'falling_mushroom' || kind === 'dripper'
      const padX = params.safePadX + (isBullet ? 4 : 0)
      const padY = params.safePadY + (isFastFall ? 8 : 0)
      for (const dt of horizons) {
        const g = gaps(cand, box, dt)
        if (g.dx < padX && g.dy < padY) {
          const penX = padX - g.dx
          const penY = padY - g.dy
          const urgency = 1 / (1 + dt * 6)
          const sev = (g.dx <= 0 && g.dy <= 0 ? 4.5 : 1.0) * urgency
          sc -= params.threatWeight * sev * (0.5 + 0.03 * Math.min(penX, penY))
        }
      }
      // Also evaluate current distance softly when very close
      const g0 = gaps(cand, box, 0)
      if (g0.dx < 36 && g0.dy < 36) {
        const dist = Math.hypot(Math.max(0, g0.dx), Math.max(0, g0.dy))
        sc -= (36 - dist) * 1.4
      }
    }

    // Horizontal alignment to chosen target
    sc -= Math.abs(cx - target.x) * params.aimWeight * target.urgency

    // Vertical band preference
    sc -= Math.abs(ny - targetY) * 0.45

    // Slight edge-avoidance to prevent corner traps
    if (cx < params.cornerEscapeMargin) {
      sc -= (params.cornerEscapeMargin - cx) * params.edgeAvoidWeight * 4
    } else if (cx > fieldW - params.cornerEscapeMargin) {
      sc -= (cx - (fieldW - params.cornerEscapeMargin)) * params.edgeAvoidWeight * 4
    }

    if (sc > bestScore) {
      bestScore = sc
      bestKeys = d.keys
    }
  }

  for (const k of bestKeys) keys.add(k)
}

export async function runSolver(options: {
  seed: number
  solver: 'baseline_reactive' | 'tas_optimal'
  params?: TasParams
  gameMode?: 'classic' | 'enhanced'
  targetWaves?: number
  maxFrames?: number
}): Promise<RunResult> {
  const mods = await loadUpstream()
  const gameMode = options.gameMode ?? 'classic'
  const targetWaves = options.targetWaves ?? 3
  const maxFrames = options.maxFrames ?? 18000 // 300s @ 60Hz
  const fieldW = mods.GRID.COLS * mods.GRID.CELL
  const fieldH = mods.GRID.ROWS * mods.GRID.CELL
  const params = options.params ?? DEFAULT_TAS_PARAMS

  const engine = createEngine(mods, gameMode)
  engine.startNewGame(options.seed)

  const actions: ActionToken[] = []
  let lives = engine.lives
  let deaths = 0
  let prevWave = engine.level
  const waveClearTicks: Record<string, number> = {}
  let prevPowerUpCount = engine.player.activePowerUps?.size ?? 0
  let powerUpsCollected = 0
  let endReason = 'budget_exceeded'

  for (let frame = 0; frame < maxFrames; frame++) {
    if (engine.mode !== 'playing') {
      endReason = engine.mode === 'gameover' ? 'game_over' : `mode_${engine.mode}`
      break
    }
    if (options.solver === 'baseline_reactive') {
      steerBaseline(engine, fieldW)
    } else {
      steerTas(engine, fieldW, fieldH, params)
    }
    const tok = keysToActionToken(engine.keys)
    actions.push(tok)
    engine.tick(FIXED_DT)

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
        waveClearTicks[String(w)] = frame + 1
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
    seed: options.seed,
    gameMode,
    targetWaves,
    maxFrames,
    actions,
    framesOrMoves: actions.length,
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
    actionsSha256: hashActions(actions),
    gameOver: engine.mode === 'gameover',
    powerUpsCollected,
  }
}
