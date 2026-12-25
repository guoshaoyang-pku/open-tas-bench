import { ARENA_H, ARENA_W, DIR_X, DIR_Y, PLAYER_HP, TICKS_PER_SECOND } from './adapter.js'
import type { Obs } from './adapter.js'

const NOVA_RADIUS = 72
const NOVA_RADIUS_SQ = NOVA_RADIUS * NOVA_RADIUS
const PLAYER_SPEED_PER_TICK = 92 / TICKS_PER_SECOND
const LOOP_TICKS = 90 * TICKS_PER_SECOND
const BOSS_TICK = 72 * TICKS_PER_SECOND

export interface KiteV2Params {
  // Core kiting & movement
  enemyRadius: number
  enemyWeight: number
  enemyPower: number
  wallMargin: number
  wallWeight: number
  centerPull: number
  orbitWeight: number
  orbitSign: number
  hordeCentroidPull: number
  commitTicks: number

  // Threat avoidance & danger override
  dangerRadius: number
  dangerCount: number
  dangerPanicWeight: number

  // Boss handling
  bossRadius: number
  bossWeight: number
  bossOrbitWeight: number
  bossApproachWeight: number
  bossApproachRange: number

  // Power & Heal gem logic
  targetPow: number
  gemPowerEarlyWeight: number
  gemPowerLateWeight: number
  gemHealWeight: number
  gemHealHpThresh: number
  gemHealEndgameTick: number
  gemRange: number

  // Nova gem conservation & endgame harvest
  novaAvoidRadius: number
  novaAvoidWeight: number
  novaAvoidMinHits: number
  midNovaMinHits: number
  midNovaWeight: number
  novaHarvestTick: number
  novaHarvestWeight: number
  novaHarvestDistBias: number
  novaHarvestMinHits: number
  finalNovaTick: number
  finalNovaWeight: number
  novaReachMargin: number
}

export function vectorToDir(vx: number, vy: number, deadzone = 0.05): number {
  const mag = Math.sqrt(vx * vx + vy * vy)
  if (mag < deadzone) return 0
  const nx = vx / mag
  const ny = vy / mag
  let bestDir = 0
  let bestDot = -Infinity
  for (let d = 1; d <= 8; d++) {
    const dot = nx * DIR_X[d]! + ny * DIR_Y[d]!
    if (dot > bestDot) {
      bestDot = dot
      bestDir = d
    }
  }
  return bestDir
}

function countNovaHits(gx: number, gy: number, enemies: Obs['enemies']): number {
  let hits = 0
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]!
    if (e.hp <= 0) continue
    const dx = e.x - gx
    const dy = e.y - gy
    if (dx * dx + dy * dy <= NOVA_RADIUS_SQ) hits++
  }
  return hits
}

export function makeTasV2(p: KiteV2Params): (obs: Obs) => number {
  let heldDir = 0
  let holdLeft = 0
  const r2Max = p.enemyRadius * p.enemyRadius
  const dangerR2 = p.dangerRadius * p.dangerRadius
  const gemR2Max = p.gemRange * p.gemRange
  const bossR2Max = p.bossRadius * p.bossRadius
  const bossAppR2 = p.bossApproachRange * p.bossApproachRange
  const novaAvoidR2 = p.novaAvoidRadius * p.novaAvoidRadius

  return (obs: Obs): number => {
    const { x: px, y: py, hp, pow } = obs.player
    const t = obs.tick
    const ticksLeft = Math.max(1, LOOP_TICKS - t)
    const maxReach = ticksLeft * PLAYER_SPEED_PER_TICK * p.novaReachMargin
    const enemies = obs.enemies
    const gems = obs.gems

    let fx = 0
    let fy = 0
    let closeEnemies = 0
    let panicX = 0
    let panicY = 0

    // Weighted repulsion centroid + global enemy centroid
    let cx = 0
    let cy = 0
    let cWeight = 0
    let gxAll = 0
    let gyAll = 0
    let aliveCount = 0

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]!
      if (e.hp <= 0) continue
      aliveCount++
      gxAll += e.x
      gyAll += e.y
      const dx = px - e.x
      const dy = py - e.y
      const d2 = dx * dx + dy * dy
      if (d2 <= dangerR2) {
        closeEnemies++
        const d = Math.sqrt(d2) + 0.5
        panicX += (dx / d)
        panicY += (dy / d)
      }
      if (d2 > r2Max) continue
      const d = Math.sqrt(d2) + 0.5
      const inv = 1 / d
      const bruteBoost = e.kind === 2 ? 1.8 : e.kind === 1 ? 1.15 : 1.0
      const w = p.enemyWeight * bruteBoost * Math.pow(p.enemyRadius / d, p.enemyPower)
      fx += dx * inv * w
      fy += dy * inv * w
      cx += e.x * w
      cy += e.y * w
      cWeight += w
    }

    // Panic escape if surrounded
    const emergency = closeEnemies >= p.dangerCount && hp < 92
    const criticalEmergency = closeEnemies >= p.dangerCount + 1 || (closeEnemies >= 1 && hp < 45)
    if (emergency || criticalEmergency) {
      fx += panicX * p.dangerPanicWeight
      fy += panicY * p.dangerPanicWeight
    }

    // Tangential kiting around weighted threat centroid
    if (cWeight > 0 && p.orbitWeight !== 0) {
      const mx = px - cx / cWeight
      const my = py - cy / cWeight
      const md = Math.sqrt(mx * mx + my * my) + 1e-3
      const tx = (-my / md) * p.orbitSign
      const ty = (mx / md) * p.orbitSign
      fx += tx * p.orbitWeight
      fy += ty * p.orbitWeight
    }

    // Pull toward global horde centroid so bullets clear distant spawns faster
    if (aliveCount > 0 && p.hordeCentroidPull > 0 && !criticalEmergency) {
      const hx = gxAll / aliveCount - px
      const hy = gyAll / aliveCount - py
      const hd = Math.sqrt(hx * hx + hy * hy) + 1
      fx += (hx / hd) * p.hordeCentroidPull
      fy += (hy / hd) * p.hordeCentroidPull
    }

    // Boss focus: stay close enough to shred immediately, orbit & repel inside bossRadius
    if (obs.boss && obs.boss.active) {
      const dx = px - obs.boss.x
      const dy = py - obs.boss.y
      const d2 = dx * dx + dy * dy
      const d = Math.sqrt(d2) + 0.5
      const inv = 1 / d
      if (d2 < bossR2Max) {
        const bw = p.bossWeight * (p.bossRadius / d)
        fx += dx * inv * bw
        fy += dy * inv * bw
        if (p.bossOrbitWeight !== 0) {
          fx += (-dy * inv) * p.orbitSign * p.bossOrbitWeight
          fy += (dx * inv) * p.orbitSign * p.bossOrbitWeight
        }
      } else if (d2 < bossAppR2 && p.bossApproachWeight > 0 && t >= BOSS_TICK) {
        fx -= dx * inv * p.bossApproachWeight
        fy -= dy * inv * p.bossApproachWeight
      }
    }

    // Soft arena wall repulsion
    const m = p.wallMargin
    if (px < m) fx += p.wallWeight * ((m - px) / m)
    else if (px > ARENA_W - m) fx -= p.wallWeight * ((px - (ARENA_W - m)) / m)
    if (py < m) fy += p.wallWeight * ((m - py) / m)
    else if (py > ARENA_H - m) fy -= p.wallWeight * ((py - (ARENA_H - m)) / m)

    // Arena center pull
    if (p.centerPull > 0) {
      const dx = ARENA_W * 0.5 - px
      const dy = ARENA_H * 0.5 - py
      const d = Math.sqrt(dx * dx + dy * dy) + 1
      fx += (dx / d) * p.centerPull * (d / (ARENA_W * 0.5))
      fy += (dy / d) * p.centerPull * (d / (ARENA_W * 0.5))
    }

    // Gem logic: power ramp, heal top-up (100 HP target), nova conservation & endgame harvest
    const inEndgame = t >= p.novaHarvestTick
    const inFinalNova = t >= p.finalNovaTick
    const needEndgameHeal = t >= p.gemHealEndgameTick && hp < PLAYER_HP

    if (gems.length > 0 && !criticalEmergency) {
      let bestScore = 0
      let gxBest = 0
      let gyBest = 0

      // Pre-filter Nova gem avoidance in midgame so we don't waste saved novas on empty spots
      const needPow = pow < p.targetPow
      const powWeight = needPow ? p.gemPowerEarlyWeight : p.gemPowerLateWeight

      for (let i = 0; i < gems.length; i++) {
        const g = gems[i]!
        const dx = g.x - px
        const dy = g.y - py
        const d2 = dx * dx + dy * dy
        const d = Math.sqrt(d2) + 2

        if (g.kind === 1) {
          if (d2 > gemR2Max && !needPow) continue
          const score = powWeight / d
          if (score > bestScore) {
            bestScore = score
            gxBest = dx / d
            gyBest = dy / d
          }
        } else if (g.kind === 0) {
          const wantHeal = hp < p.gemHealHpThresh * PLAYER_HP || needEndgameHeal
          if (!wantHeal) {
            if (d2 > gemR2Max) continue
            const score = (0.15 * p.gemHealWeight) / d
            if (score > bestScore) {
              bestScore = score
              gxBest = dx / d
              gyBest = dy / d
            }
          } else {
            const healUrgency = needEndgameHeal
              ? (d <= maxReach ? p.gemHealWeight * 8.0 : 0)
              : p.gemHealWeight * (hp < 50 ? 3.0 : 1.5)
            const score = healUrgency / d
            if (score > bestScore) {
              bestScore = score
              gxBest = dx / d
              gyBest = dy / d
            }
          }
        } else {
          // Nova gem (kind === 2)
          if (inEndgame) {
            if (d > maxReach) continue
            const hits = countNovaHits(g.x, g.y, enemies)
            const minH = inFinalNova ? 1 : p.novaHarvestMinHits
            if (hits < minH) continue
            const baseW = inFinalNova ? p.finalNovaWeight : p.novaHarvestWeight
            const score = (baseW * hits) / (d + p.novaHarvestDistBias)
            if (score > bestScore) {
              bestScore = score
              gxBest = dx / d
              gyBest = dy / d
            }
          } else {
            // Midgame: avoid low-value nova gems to save them for endgame!
            if (d2 <= novaAvoidR2 || d2 <= gemR2Max) {
              const hits = countNovaHits(g.x, g.y, enemies)
              if (hits >= p.midNovaMinHits) {
                const score = (p.midNovaWeight * (hits / 20)) / d
                if (score > bestScore) {
                  bestScore = score
                  gxBest = dx / d
                  gyBest = dy / d
                }
              } else if (d2 <= novaAvoidR2 && hits < p.novaAvoidMinHits && p.novaAvoidWeight > 0) {
                const push = p.novaAvoidWeight * ((p.novaAvoidRadius - d) / p.novaAvoidRadius)
                fx -= (dx / d) * push
                fy -= (dy / d) * push
              }
            }
          }
        }
      }

      if (bestScore > 0) {
        const pullCap = inFinalNova ? 48 : inEndgame ? 34 : 24
        const pull = Math.min(pullCap, bestScore * 90)
        fx += gxBest * pull
        fy += gyBest * pull
      }
    }

    if ((emergency || criticalEmergency || inFinalNova) && holdLeft > 0) {
      holdLeft = 0
    }
    if (holdLeft > 0) {
      holdLeft--
      return heldDir
    }
    const dir = vectorToDir(fx, fy, 0.05)
    heldDir = dir
    holdLeft = Math.max(0, (inEndgame ? 1 : p.commitTicks) - 1)
    return dir
  }
}

export const V2_SEED_PARAMS: KiteV2Params[] = [
  // Aggressive nova-hoard + endgame sweep
  {
    enemyRadius: 44,
    enemyWeight: 1.6,
    enemyPower: 2.3,
    wallMargin: 36,
    wallWeight: 12,
    centerPull: 3.5,
    orbitWeight: 4.5,
    orbitSign: 1,
    hordeCentroidPull: 1.8,
    commitTicks: 1,
    dangerRadius: 24,
    dangerCount: 3,
    dangerPanicWeight: 18,
    bossRadius: 68,
    bossWeight: 5.5,
    bossOrbitWeight: 4.0,
    bossApproachWeight: 3.0,
    bossApproachRange: 190,
    targetPow: 72,
    gemPowerEarlyWeight: 16.0,
    gemPowerLateWeight: 2.5,
    gemHealWeight: 14.0,
    gemHealHpThresh: 0.78,
    gemHealEndgameTick: 5150,
    gemRange: 220,
    novaAvoidRadius: 20,
    novaAvoidWeight: 14.0,
    novaAvoidMinHits: 18,
    midNovaMinHits: 30,
    midNovaWeight: 10.0,
    novaHarvestTick: 4800,
    novaHarvestWeight: 3.5,
    novaHarvestDistBias: 18,
    novaHarvestMinHits: 6,
    finalNovaTick: 5260,
    finalNovaWeight: 8.0,
    novaReachMargin: 0.96,
  },
  // High-power farming + early endgame nova chain
  {
    enemyRadius: 50,
    enemyWeight: 1.8,
    enemyPower: 2.5,
    wallMargin: 44,
    wallWeight: 16,
    centerPull: 4.0,
    orbitWeight: 5.5,
    orbitSign: -1,
    hordeCentroidPull: 2.5,
    commitTicks: 1,
    dangerRadius: 26,
    dangerCount: 2,
    dangerPanicWeight: 20,
    bossRadius: 72,
    bossWeight: 6.0,
    bossOrbitWeight: 4.5,
    bossApproachWeight: 4.0,
    bossApproachRange: 210,
    targetPow: 90,
    gemPowerEarlyWeight: 20.0,
    gemPowerLateWeight: 4.0,
    gemHealWeight: 16.0,
    gemHealHpThresh: 0.82,
    gemHealEndgameTick: 5100,
    gemRange: 240,
    novaAvoidRadius: 22,
    novaAvoidWeight: 16.0,
    novaAvoidMinHits: 22,
    midNovaMinHits: 38,
    midNovaWeight: 12.0,
    novaHarvestTick: 4650,
    novaHarvestWeight: 4.2,
    novaHarvestDistBias: 14,
    novaHarvestMinHits: 5,
    finalNovaTick: 5220,
    finalNovaWeight: 9.0,
    novaReachMargin: 0.97,
  },
  // Late burst sweep (save almost all novas for last 5s)
  {
    enemyRadius: 40,
    enemyWeight: 1.4,
    enemyPower: 2.2,
    wallMargin: 32,
    wallWeight: 10,
    centerPull: 5.0,
    orbitWeight: 3.5,
    orbitSign: 1,
    hordeCentroidPull: 3.2,
    commitTicks: 1,
    dangerRadius: 22,
    dangerCount: 3,
    dangerPanicWeight: 22,
    bossRadius: 65,
    bossWeight: 6.5,
    bossOrbitWeight: 3.0,
    bossApproachWeight: 5.0,
    bossApproachRange: 220,
    targetPow: 75,
    gemPowerEarlyWeight: 18.0,
    gemPowerLateWeight: 1.5,
    gemHealWeight: 18.0,
    gemHealHpThresh: 0.85,
    gemHealEndgameTick: 5200,
    gemRange: 260,
    novaAvoidRadius: 24,
    novaAvoidWeight: 18.0,
    novaAvoidMinHits: 28,
    midNovaMinHits: 45,
    midNovaWeight: 8.0,
    novaHarvestTick: 5050,
    novaHarvestWeight: 5.0,
    novaHarvestDistBias: 12,
    novaHarvestMinHits: 4,
    finalNovaTick: 5300,
    finalNovaWeight: 12.0,
    novaReachMargin: 0.98,
  },
]
