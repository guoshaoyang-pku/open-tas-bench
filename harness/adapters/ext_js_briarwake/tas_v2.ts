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

type Box = { x: number; y: number; w: number; h: number }
type Mover = Box & { vx?: number; vy?: number }

export interface TasV2Params {
  lookaheadSec: number
  safePadX: number
  safePadY: number
  threatWeight: number
  targetRowPref: number // 0 = top of player zone (shortest bullet flight), 1 = bottom
  aimWeight: number
  vertWeight: number
  powerUpWeight: number
  powerUpMinY: number
  spiderPriorityDist: number
  fleaPriorityDist: number
  skitterEnabled: number // 0 or 1
  leadScale: number
  mushroomClearWeight: number
  edgeAvoidWeight: number
  ufoPriority: number
  cornerEscapeMargin: number
  headBonus: number
  lowRowWeight: number
  distPenalty: number
  fireMode: number // 0=always, 1=predictive_lenient, 2=predictive_strict
  fireHitPad: number // horizontal tolerance px for predicted hit
  mushShootRows: number // allow shooting mushroom if centipede within this many rows above
  panicRow: number // always fire when any centipede >= this row
  dodgeCentMult: number // extra weight for dodging centipede vs other threats
  spiderDodgeOnlyWhenNear: number // 0 or 1
}

export const BASE_V2_PARAMS: TasV2Params = {
  lookaheadSec: 0.45,
  safePadX: 10,
  safePadY: 14,
  threatWeight: 180,
  targetRowPref: 0.05,
  aimWeight: 2.6,
  vertWeight: 0.8,
  powerUpWeight: 1.4,
  powerUpMinY: 260,
  spiderPriorityDist: 110,
  fleaPriorityDist: 85,
  skitterEnabled: 0,
  leadScale: 1.0,
  mushroomClearWeight: 0.9,
  edgeAvoidWeight: 0.06,
  ufoPriority: 0.0,
  cornerEscapeMargin: 16,
  headBonus: 40,
  lowRowWeight: 18,
  distPenalty: 0.35,
  fireMode: 1,
  fireHitPad: 10,
  mushShootRows: 22,
  panicRow: 18,
  dodgeCentMult: 1.2,
  spiderDodgeOnlyWhenNear: 0,
}

const TARGET_WAVES = 3
const GAME_MODE: 'classic' | 'enhanced' = 'classic'
const LEVEL_ID = `classic_${TARGET_WAVES}waves_0death_fast`
const BULLET_SPEED = 640 * (25 / 37) // 432.4324 px/s
const CELL = 16
const FIELD_W = 25 * CELL
const FIELD_H = 25 * CELL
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
      out.push({ box: { x: m.x, y: m.y, w: CELL, h: CELL, vx: 0, vy: m.vy ?? 160 }, kind: 'falling_mushroom' })
    }
  }
  for (const b of engine.reflectedBullets) {
    if (b.active) {
      out.push({ box: { x: b.x - 2, y: b.y - 4, w: 4, h: 8, vx: 0, vy: b.vy ?? 400 }, kind: 'reflected_shot' })
    }
  }
  const centSpeedPx = (4.6 + Math.min(engine.level - 1, 10) * 0.4) * CELL
  for (const cent of engine.centipedes) {
    for (const s of cent.segments) {
      const pos = cent.segmentPixel(s)
      const dir = s.dir >= 0 ? 1 : -1
      out.push({
        box: { x: pos.x, y: pos.y, w: CELL, h: CELL, vx: dir * centSpeedPx, vy: 0 },
        kind: 'thornworm',
      })
    }
  }
  return out
}

function gaps(p: Box, t: Mover, dt: number): { dx: number; dy: number } {
  const tx = t.x + (t.vx ?? 0) * dt
  const ty = t.y + (t.vy ?? 0) * dt
  return {
    dx: Math.max(tx - (p.x + p.w), p.x - (tx + t.w)),
    dy: Math.max(ty - (p.y + p.h), p.y - (ty + t.h)),
  }
}

function powerUpValue(type: string): number {
  if (type === 'machine_gun') return 4.0
  if (type === 'diamond') return 3.6
  if (type === 'house_cleaning') return 3.4
  if (type === 'guided') return 3.2
  if (type === 'triple') return 3.0
  if (type === 'multiplier') return 2.4
  if (type === 'extra_man') return 1.5
  if (type === 'shield') return 1.6
  if (type === 'lock') return 0.5
  return 1.0
}

function shouldFire(engine: any, p: any, params: TasV2Params): boolean {
  if (params.fireMode <= 0) return true
  if (p.autofireTime > 0 || p.activePowerUps?.has?.('machine_gun') || p.activePowerUps?.has?.('guided')) {
    return true
  }
  // If bullet already in flight, holding fire costs nothing until it clears
  if (p.bullets?.some((b: any) => b.active)) return false

  const hasDiamond = p.activePowerUps?.has?.('diamond')
  const bx = p.x + p.w / 2
  const by = p.y - 6
  const col = Math.max(0, Math.min(24, Math.floor(bx / CELL)))

  // Always fire if a centipede segment is near the player rows (panic safety)
  let lowestRow = -1
  let centInColRow = -1
  const centSpeedPx = (4.6 + Math.min(engine.level - 1, 10) * 0.4) * CELL
  for (const cent of engine.centipedes) {
    for (const s of cent.segments) {
      if (s.r > lowestRow) lowestRow = s.r
      const pos = cent.segmentPixel(s)
      const cy = pos.y + 8
      if (cy >= by) continue
      const tFlight = (by - cy) / BULLET_SPEED
      const dir = s.dir >= 0 ? 1 : -1
      let predX = pos.x + 8 + dir * centSpeedPx * tFlight * params.leadScale
      if (predX < 8) predX = 16 - predX
      if (predX > FIELD_W - 8) predX = 2 * (FIELD_W - 8) - predX
      if (Math.abs(predX - bx) <= params.fireHitPad) {
        if (s.r > centInColRow) centInColRow = s.r
      }
    }
  }
  if (lowestRow >= params.panicRow) return true

  // Check spiders overhead
  for (const s of engine.spiders) {
    const sy = s.y + s.h / 2
    if (sy >= by) continue
    const tFlight = (by - sy) / BULLET_SPEED
    const predX = s.x + s.w / 2 + (s.vx ?? 0) * tFlight * params.leadScale
    if (Math.abs(predX - bx) <= s.w * 0.65 + 6) return true
  }
  // Check fleas overhead
  for (const f of engine.fleas) {
    if (f.y < by && Math.abs(f.x + f.w / 2 - bx) <= f.w * 0.65 + 6) return true
  }
  // Check skitters overhead
  if (params.skitterEnabled > 0.5) {
    for (const sk of engine.skitters) {
      const sy = sk.y + sk.h / 2
      if (sy >= by) continue
      const tFlight = (by - sy) / BULLET_SPEED
      const predX = sk.x + sk.w / 2 + (sk.vx ?? 0) * tFlight * params.leadScale
      if (Math.abs(predX - bx) <= sk.w * 0.65 + 5) return true
    }
  }

  // Find lowest blocking mushroom in this column
  let lowestMushRow = -1
  if (!hasDiamond) {
    for (let r = Math.min(24, Math.floor(by / CELL)); r >= 0; r--) {
      const m = engine.grid.get(col, r)
      if (m && m.hp > 0) {
        lowestMushRow = r
        break
      }
    }
  }

  if (centInColRow >= 0) {
    // Either unobstructed or willing to drill blocking mushroom
    if (lowestMushRow < 0 || lowestMushRow < centInColRow) return true
    if (params.fireMode < 2 || lowestMushRow - centInColRow <= params.mushShootRows) return true
  }

  // If no centipede is aligned yet, in lenient mode still drill mushrooms right under lowest segment
  if (params.fireMode === 1 && lowestMushRow >= 0 && lowestMushRow >= lowestRow - 3 && lowestRow >= 0) {
    for (const cent of engine.centipedes) {
      for (const s of cent.segments) {
        if (Math.abs(s.c - col) <= 2 && s.r <= lowestMushRow) return true
      }
    }
  }

  return false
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

function chooseTargetX(engine: any, p: Box, params: TasV2Params): { x: number; urgency: number } {
  const px = p.x + p.w / 2
  const py = p.y + p.h / 2

  // 1. High-value falling power-up
  if (params.powerUpWeight > 0) {
    let bestPu: { x: number; score: number } | null = null
    for (const pu of engine.powerUps ?? []) {
      if (pu.y > p.y + p.h + 4 || pu.y < params.powerUpMinY) continue
      const dist = Math.hypot(pu.x - px, pu.y - py)
      const val = powerUpValue(pu.type) * params.powerUpWeight * 120 - dist * 0.6
      if (val > (bestPu?.score ?? 20)) {
        bestPu = { x: Math.max(12, Math.min(FIELD_W - 12, pu.x)), score: val }
      }
    }
    if (bestPu) return { x: bestPu.x, urgency: 1.5 }
  }

  // 2. Dangerous nearby spider (Orrin) overhead
  if (params.spiderPriorityDist > 0) {
    let bestSpider: { x: number; score: number } | null = null
    for (const s of engine.spiders) {
      if (s.y + s.h >= p.y + 8) continue
      const dist = Math.hypot(s.x + s.w / 2 - px, s.y + s.h / 2 - py)
      if (dist < params.spiderPriorityDist) {
        const tFlight = Math.max(0, (py - (s.y + s.h / 2)) / BULLET_SPEED) * params.leadScale
        const leadX = Math.max(8, Math.min(FIELD_W - 8, s.x + s.w / 2 + (s.vx ?? 0) * tFlight))
        const sc = 300 - dist
        if (sc > (bestSpider?.score ?? -Infinity)) bestSpider = { x: leadX, score: sc }
      }
    }
    if (bestSpider) return { x: bestSpider.x, urgency: 1.8 }
  }

  // 3. Flea falling near player
  if (params.fleaPriorityDist > 0) {
    for (const f of engine.fleas) {
      if (f.y < p.y - 6 && f.y > 140) {
        if (Math.abs(f.x + f.w / 2 - px) < params.fleaPriorityDist) {
          return { x: f.x + f.w / 2, urgency: 1.45 }
        }
      }
    }
  }

  // 4. Skitter overhead (optional)
  if (params.skitterEnabled > 0.5) {
    for (const sk of engine.skitters) {
      if (sk.y + sk.h < p.y - 8) {
        const tFlight = Math.max(0, (py - sk.y) / BULLET_SPEED) * params.leadScale
        const leadX = Math.max(8, Math.min(FIELD_W - 8, sk.x + sk.w / 2 + (sk.vx ?? 0) * tFlight))
        return { x: leadX, urgency: 1.25 }
      }
    }
  }

  // 5. Centipede segment with predictive horizontal lead
  const centSpeedPx = (4.6 + Math.min(engine.level - 1, 10) * 0.4) * CELL
  const hasDiamond = engine.player?.activePowerUps?.has?.('diamond')
  let bestSeg: { x: number; score: number } | null = null
  for (const cent of engine.centipedes) {
    for (const s of cent.segments) {
      const pos = cent.segmentPixel(s)
      const cx = pos.x + 8
      const cy = pos.y + 8
      const tFlight = Math.max(0, (py - cy) / BULLET_SPEED) * params.leadScale
      const dir = s.dir >= 0 ? 1 : -1
      let predX = cx + dir * centSpeedPx * tFlight
      if (predX < 8) predX = 16 - predX
      if (predX > FIELD_W - 8) predX = 2 * (FIELD_W - 8) - predX

      let mushPenalty = 0
      if (!hasDiamond) {
        const col = Math.max(0, Math.min(24, Math.floor(predX / CELL)))
        for (let r = s.r + 1; r < 21; r++) {
          const m = engine.grid.get(col, r)
          if (m && m.hp > 0) mushPenalty += m.hp
        }
      }
      const headBonus = s.head ? params.headBonus : 0
      const distPenalty = Math.abs(predX - px) * params.distPenalty
      const sc = s.r * params.lowRowWeight + headBonus - distPenalty - mushPenalty * (2.0 - params.mushroomClearWeight)
      if (sc > (bestSeg?.score ?? -Infinity)) {
        bestSeg = { x: Math.max(8, Math.min(FIELD_W - 8, predX)), score: sc }
      }
    }
  }
  if (bestSeg) return { x: bestSeg.x, urgency: 1.0 }

  // 6. UFO bonus
  if (engine.ufos?.length > 0 && params.ufoPriority > 0) {
    const u = engine.ufos[0]
    const tFlight = Math.max(0, (py - u.y) / BULLET_SPEED) * params.leadScale
    return {
      x: Math.max(8, Math.min(FIELD_W - 8, u.x + u.w / 2 + (u.vx ?? 0) * tFlight)),
      urgency: params.ufoPriority,
    }
  }

  return { x: FIELD_W / 2, urgency: 0.4 }
}

function steerTasV2(engine: any, params: TasV2Params): void {
  const keys: Set<string> = engine.keys
  keys.clear()
  const p = engine.player
  if (!p.alive) return

  // Fire decision
  if (shouldFire(engine, p, params)) {
    const hasShield = p.activePowerUps?.has?.('shield')
    let dangerReflect = false
    if (!hasShield && engine.level >= 15) {
      const col = Math.max(0, Math.min(24, Math.floor((p.x + p.w / 2) / CELL)))
      for (let r = 20; r >= 10; r--) {
        const m = engine.grid.get(col, r)
        if (m && m.reflective) {
          dangerReflect = true
          break
        }
      }
    }
    if (!dangerReflect) keys.add('Space')
  }

  const zoneTop = FIELD_H - 4 * CELL
  const zoneBottom = FIELD_H - p.h
  const targetY = zoneTop + (zoneBottom - zoneTop) * params.targetRowPref
  const target = chooseTargetX(engine, p, params)
  const threats = threatsOf(engine)
  const stepDist = (p.speed ?? 243.24) * 0.085
  const horizons = [0, 0.05, 0.12, 0.22, params.lookaheadSec]

  let bestScore = -Infinity
  let bestKeys: string[] = []

  for (const d of DIRS) {
    const nx = Math.max(0, Math.min(FIELD_W - p.w, p.x + d.dx * stepDist))
    const ny = Math.max(zoneTop, Math.min(zoneBottom, p.y + d.dy * stepDist * 0.85))
    const cand: Box = { x: nx, y: ny, w: p.w, h: p.h }
    const cx = nx + p.w / 2

    let sc = 0
    for (const { box, kind } of threats) {
      const isBullet = kind === 'reflected_shot'
      const isFastFall = kind === 'falling_mushroom' || kind === 'dripper'
      const isCent = kind === 'thornworm'
      const isSpider = kind === 'weaver'
      if (isSpider && params.spiderDodgeOnlyWhenNear > 0.5) {
        const g0 = gaps(cand, box, 0)
        if (g0.dx > 50 || g0.dy > 50) continue
      }
      const padX = params.safePadX + (isBullet ? 4 : 0)
      const padY = params.safePadY + (isFastFall ? 8 : 0)
      const kindMult = isCent ? params.dodgeCentMult : 1.0
      for (const dt of horizons) {
        const g = gaps(cand, box, dt)
        if (g.dx < padX && g.dy < padY) {
          const penX = padX - g.dx
          const penY = padY - g.dy
          const urgency = 1 / (1 + dt * 6)
          const sev = (g.dx <= 0 && g.dy <= 0 ? 4.5 : 1.0) * urgency
          sc -= params.threatWeight * kindMult * sev * (0.5 + 0.03 * Math.min(penX, penY))
        }
      }
      const g0 = gaps(cand, box, 0)
      if (g0.dx < 34 && g0.dy < 34) {
        const dist = Math.hypot(Math.max(0, g0.dx), Math.max(0, g0.dy))
        sc -= (34 - dist) * 1.4 * kindMult
      }
    }

    sc -= Math.abs(cx - target.x) * params.aimWeight * target.urgency
    sc -= Math.abs(ny - targetY) * params.vertWeight

    if (cx < params.cornerEscapeMargin) {
      sc -= (params.cornerEscapeMargin - cx) * params.edgeAvoidWeight * 4
    } else if (cx > FIELD_W - params.cornerEscapeMargin) {
      sc -= (cx - (FIELD_W - params.cornerEscapeMargin)) * params.edgeAvoidWeight * 4
    }

    if (sc > bestScore) {
      bestScore = sc
      bestKeys = d.keys
    }
  }

  for (const k of bestKeys) keys.add(k)
}

export function runTasV2Sync(
  mods: Awaited<ReturnType<typeof loadUpstream>>,
  seed: number,
  params: TasV2Params,
  maxFrames: number,
  abortOnDeath = false,
  recordActions = true
): RunResult | null {
  const engine = createEngine(mods, GAME_MODE)
  engine.startNewGame(seed)

  const actions: ActionToken[] = []
  let lives = engine.lives
  let deaths = 0
  let prevWave = engine.level
  const waveClearTicks: Record<string, number> = {}
  let prevPowerUpCount = engine.player.activePowerUps?.size ?? 0
  let powerUpsCollected = 0
  let endReason = 'budget_exceeded'
  let frames = 0

  for (let frame = 0; frame < maxFrames; frame++) {
    if (engine.mode !== 'playing') {
      endReason = engine.mode === 'gameover' ? 'game_over' : `mode_${engine.mode}`
      break
    }
    steerTasV2(engine, params)
    if (recordActions) actions.push(keysToActionToken(engine.keys))
    engine.tick(FIXED_DT)
    frames = frame + 1

    if (engine.lives < lives) {
      deaths += lives - engine.lives
      if (abortOnDeath) return null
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
      if (engine.level - 1 >= TARGET_WAVES) {
        endReason = 'target_waves_cleared'
        break
      }
    }
  }

  const wavesCleared = Math.max(0, engine.level - 1)
  return {
    seed,
    gameMode: GAME_MODE,
    targetWaves: TARGET_WAVES,
    maxFrames,
    actions: recordActions ? actions : [],
    framesOrMoves: frames,
    score: engine.score,
    wavesCleared,
    waveReached: engine.level,
    waveClearTicks,
    livesRemaining: engine.lives,
    deaths,
    shotsFired: engine.player.shotsFired ?? 0,
    solved: wavesCleared >= TARGET_WAVES && deaths === 0,
    endReason,
    determinismHash: recordActions ? hashState(engine) : '',
    actionsSha256: recordActions ? hashActions(actions) : '',
    gameOver: engine.mode === 'gameover',
    powerUpsCollected,
  }
}
