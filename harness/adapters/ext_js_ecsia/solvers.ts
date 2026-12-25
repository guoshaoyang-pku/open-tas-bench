import { ARENA_H, ARENA_W, DIR_X, DIR_Y, PLAYER_HP } from './adapter.js'
import type { Obs } from './adapter.js'

export interface KiteParams {
  enemyRadius: number
  enemyWeight: number
  enemyPower: number
  wallMargin: number
  wallWeight: number
  centerPull: number
  orbitWeight: number
  orbitSign: number
  gemPowerWeight: number
  gemHealWeight: number
  gemHealHpThresh: number
  gemNovaWeight: number
  gemRange: number
  dangerRadius: number
  dangerCount: number
  bossRadius: number
  bossWeight: number
  bossOrbitWeight: number
  commitTicks: number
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

/**
 * Simple reactive baseline: move straight away from the single nearest enemy.
 * Ignores gems, arena corners, horde centroids, and boss orbiting.
 */
export function makeBaselineReactive(): (obs: Obs) => number {
  return (obs: Obs): number => {
    const px = obs.player.x
    const py = obs.player.y
    let bestD2 = Infinity
    let nx = 0
    let ny = 0
    for (let i = 0; i < obs.enemies.length; i++) {
      const e = obs.enemies[i]!
      if (e.hp <= 0) continue
      const dx = px - e.x
      const dy = py - e.y
      const d2 = dx * dx + dy * dy
      if (d2 < bestD2) {
        bestD2 = d2
        nx = dx
        ny = dy
      }
    }
    if (obs.boss && obs.boss.active) {
      const dx = px - obs.boss.x
      const dy = py - obs.boss.y
      const d2 = dx * dx + dy * dy
      if (d2 < bestD2) {
        bestD2 = d2
        nx = dx
        ny = dy
      }
    }
    if (!Number.isFinite(bestD2) || bestD2 > 180 * 180) return 0
    return vectorToDir(nx, ny, 0.01)
  }
}

/**
 * Parameterized TAS kiting / gem-chasing / boss-orbiting solver.
 * Reads only live observation state — never mutates game rules.
 */
export function makeTasKiting(params: KiteParams): (obs: Obs) => number {
  let heldDir = 0
  let holdLeft = 0
  const r2Max = params.enemyRadius * params.enemyRadius
  const dangerR2 = params.dangerRadius * params.dangerRadius
  const gemR2Max = params.gemRange * params.gemRange
  const bossR2Max = params.bossRadius * params.bossRadius

  return (obs: Obs): number => {
    const { x: px, y: py, hp } = obs.player
    let fx = 0
    let fy = 0
    let closeEnemies = 0

    // Horde repulsion + tangent orbit around nearby threats
    let cx = 0
    let cy = 0
    let cWeight = 0
    for (let i = 0; i < obs.enemies.length; i++) {
      const e = obs.enemies[i]!
      if (e.hp <= 0) continue
      const dx = px - e.x
      const dy = py - e.y
      const d2 = dx * dx + dy * dy
      if (d2 <= dangerR2) closeEnemies++
      if (d2 > r2Max) continue
      const d = Math.sqrt(d2) + 0.5
      const inv = 1 / d
      const bruteBoost = e.kind === 2 ? 1.8 : e.kind === 1 ? 1.15 : 1.0
      const w = params.enemyWeight * bruteBoost * Math.pow(params.enemyRadius / d, params.enemyPower)
      fx += dx * inv * w
      fy += dy * inv * w
      cx += e.x * w
      cy += e.y * w
      cWeight += w
    }

    // Tangential kiting around the weighted threat centroid
    if (cWeight > 0 && params.orbitWeight !== 0) {
      const mx = px - cx / cWeight
      const my = py - cy / cWeight
      const md = Math.sqrt(mx * mx + my * my) + 1e-3
      const tx = (-my / md) * params.orbitSign
      const ty = (mx / md) * params.orbitSign
      fx += tx * params.orbitWeight
      fy += ty * params.orbitWeight
    }

    // Boss repulsion + orbit
    if (obs.boss && obs.boss.active) {
      const dx = px - obs.boss.x
      const dy = py - obs.boss.y
      const d2 = dx * dx + dy * dy
      if (d2 < bossR2Max) {
        const d = Math.sqrt(d2) + 0.5
        const inv = 1 / d
        const bw = params.bossWeight * (params.bossRadius / d)
        fx += dx * inv * bw
        fy += dy * inv * bw
        if (params.bossOrbitWeight !== 0) {
          fx += (-dy * inv) * params.orbitSign * params.bossOrbitWeight
          fy += (dx * inv) * params.orbitSign * params.bossOrbitWeight
        }
      }
    }

    // Soft arena wall repulsion so we never get pinned in corners
    const m = params.wallMargin
    if (px < m) fx += params.wallWeight * ((m - px) / m)
    else if (px > ARENA_W - m) fx -= params.wallWeight * ((px - (ARENA_W - m)) / m)
    if (py < m) fy += params.wallWeight * ((m - py) / m)
    else if (py > ARENA_H - m) fy -= params.wallWeight * ((py - (ARENA_H - m)) / m)

    // Mild arena-center pull to stay mobile in a loop
    if (params.centerPull > 0) {
      const dx = ARENA_W * 0.5 - px
      const dy = ARENA_H * 0.5 - py
      const d = Math.sqrt(dx * dx + dy * dy) + 1
      fx += (dx / d) * params.centerPull * (d / (ARENA_W * 0.5))
      fy += (dy / d) * params.centerPull * (d / (ARENA_W * 0.5))
    }

    // Gem attraction (power / heal / nova) unless acutely crowded
    const emergency = closeEnemies >= params.dangerCount
    if (!emergency && obs.gems.length > 0) {
      let bestScore = 0
      let gxBest = 0
      let gyBest = 0
      for (let i = 0; i < obs.gems.length; i++) {
        const g = obs.gems[i]!
        const dx = g.x - px
        const dy = g.y - py
        const d2 = dx * dx + dy * dy
        if (d2 > gemR2Max) continue
        let gw = 0
        if (g.kind === 1) {
          gw = params.gemPowerWeight
        } else if (g.kind === 0) {
          gw = hp < params.gemHealHpThresh * PLAYER_HP ? params.gemHealWeight : 0.25 * params.gemHealWeight
        } else {
          gw = params.gemNovaWeight * (1 + Math.min(2, obs.enemies.length / 40))
        }
        const d = Math.sqrt(d2) + 4
        const score = gw / d
        if (score > bestScore) {
          bestScore = score
          gxBest = dx / d
          gyBest = dy / d
        }
      }
      if (bestScore > 0) {
        const pull = Math.min(18, bestScore * 80)
        fx += gxBest * pull
        fy += gyBest * pull
      }
    }

    if (emergency && holdLeft > 0) {
      holdLeft = 0
    }
    if (holdLeft > 0) {
      holdLeft--
      return heldDir
    }
    const dir = vectorToDir(fx, fy, 0.05)
    heldDir = dir
    holdLeft = Math.max(0, params.commitTicks - 1)
    return dir
  }
}

export const DEFAULT_KITE_PARAMS: KiteParams = {
  enemyRadius: 72,
  enemyWeight: 1.4,
  enemyPower: 1.6,
  wallMargin: 42,
  wallWeight: 12,
  centerPull: 2.2,
  orbitWeight: 4.5,
  orbitSign: 1,
  gemPowerWeight: 6.0,
  gemHealWeight: 8.0,
  gemHealHpThresh: 0.75,
  gemNovaWeight: 7.0,
  gemRange: 140,
  dangerRadius: 22,
  dangerCount: 3,
  bossRadius: 95,
  bossWeight: 4.0,
  bossOrbitWeight: 5.0,
  commitTicks: 2,
}
