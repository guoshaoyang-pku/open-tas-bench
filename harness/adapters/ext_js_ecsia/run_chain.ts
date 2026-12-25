import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { ARENA_H, ARENA_W, DIR_X, DIR_Y, LOOP_TICKS, PLAYER_HP, TICKS_PER_SECOND, replayEpisode, runEpisode } from "./adapter.js"
import type { EpisodeResult, Obs } from "./adapter.js"

const COMMIT_SHA = "66c01811"
const GAME_ID = "ext_js_ecsia"
const LEVEL_ID = "echo_survivors_loop90s"
const OVERDRIVE = 1
const NOVA_R2 = 72 * 72
const SPEED_PER_TICK = 92 / TICKS_PER_SECOND
const BOSS_TICK = 72 * TICKS_PER_SECOND

export interface ChainParams {
  // Phase 1: early survival + power ramp (before dashStartTick)
  enemyRadius: number
  enemyWeight: number
  enemyPower: number
  wallMargin: number
  wallWeight: number
  centerPull: number
  orbitWeight: number
  orbitSign: number
  earlyPowWeight: number
  earlyHealWeight: number
  earlyHealHp: number
  earlyNovaWeight: number
  earlyNovaMinHits: number

  // Phase 2: nova chain dashing (t >= dashStartTick)
  dashStartTick: number
  dashDistBias: number
  dashDistPow: number
  dashMinHits: number
  dashHpFloor: number
  dashPowTarget: number
  dashPowWeight: number

  // Phase 3: endgame maximize kills (t >= endgameTick)
  endgameTick: number
  endgameDistBias: number
  endgameDistPow: number
  endgameMinHits: number
  endgameReachMargin: number
  endgameHealTick: number

  // Boss safety
  bossSafeRadius: number
  bossOrbitBias: number
  // Commit target gem until picked up (prevents jitter!)
  lockTarget: boolean
  // Only re-evaluate target every N ticks if lockTarget=false
  retargetTicks: number
}

function vectorToDir(vx: number, vy: number, deadzone = 0.01): number {
  const mag = Math.sqrt(vx * vx + vy * vy)
  if (mag < deadzone) return 0
  const nx = vx / mag
  const ny = vy / mag
  let best = 0
  let bestDot = -Infinity
  for (let d = 1; d <= 8; d++) {
    const dot = nx * DIR_X[d]! + ny * DIR_Y[d]!
    if (dot > bestDot) {
      bestDot = dot
      best = d
    }
  }
  return best
}

function countHits(gx: number, gy: number, enemies: Obs["enemies"]): number {
  let h = 0
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]!
    if (e.hp <= 0) continue
    const dx = e.x - gx
    const dy = e.y - gy
    if (dx * dx + dy * dy <= NOVA_R2) h++
  }
  return h
}

function makeChainPolicy(p: ChainParams): (obs: Obs) => number {
  let lockedX = -999
  let lockedY = -999
  let lockedKind = -1
  let retargetIn = 0

  return (obs: Obs): number => {
    const { x: px, y: py, hp, pow } = obs.player
    const t = obs.tick
    const enemies = obs.enemies
    const gems = obs.gems
    const ticksLeft = Math.max(1, LOOP_TICKS - t)
    const maxReach = ticksLeft * SPEED_PER_TICK * p.endgameReachMargin

    // Helper: check if locked gem still exists
    let lockValid = false
    if (lockedKind >= 0) {
      for (let i = 0; i < gems.length; i++) {
        const g = gems[i]!
        if (g.kind === lockedKind && Math.abs(g.x - lockedX) < 0.5 && Math.abs(g.y - lockedY) < 0.5) {
          const d = Math.hypot(g.x - px, g.y - py)
          if (t < p.endgameTick || d <= maxReach) {
            lockValid = true
          }
          break
        }
      }
      if (!lockValid) lockedKind = -1
    }

    // Immediate boss safety: never collide with boss (70 DPS)
    if (obs.boss && obs.boss.active) {
      const dx = px - obs.boss.x
      const dy = py - obs.boss.y
      const d = Math.hypot(dx, dy) + 0.01
      if (d < p.bossSafeRadius) {
        lockedKind = -1
        const tx = -dy * p.orbitSign * p.bossOrbitBias
        const ty = dx * p.orbitSign * p.bossOrbitBias
        return vectorToDir(dx + tx, dy + ty)
      }
    }

    // Phase 2 & 3: Direct Nova Chain Dashing!
    if (t >= p.dashStartTick && gems.length > 0) {
      // Heal emergency or endgame 100 HP top-up
      const needHeal = hp < p.dashHpFloor || (t >= p.endgameHealTick && hp < PLAYER_HP)
      if (needHeal) {
        let bestD = Infinity
        let hx = 0
        let hy = 0
        for (let i = 0; i < gems.length; i++) {
          const g = gems[i]!
          if (g.kind !== 0) continue
          const d = Math.hypot(g.x - px, g.y - py)
          if (t >= p.endgameHealTick && d > maxReach) continue
          if (d < bestD) {
            bestD = d
            hx = g.x
            hy = g.y
          }
        }
        if (bestD < Infinity) {
          lockedKind = 0
          lockedX = hx
          lockedY = hy
          return vectorToDir(hx - px, hy - py)
        }
      }

      // Need early power in dash phase?
      if (pow < p.dashPowTarget && t < p.endgameTick) {
        let bestD = Infinity
        let gx = 0
        let gy = 0
        for (let i = 0; i < gems.length; i++) {
          const g = gems[i]!
          if (g.kind !== 1) continue
          const d = Math.hypot(g.x - px, g.y - py)
          if (d < bestD) {
            bestD = d
            gx = g.x
            gy = g.y
          }
        }
        if (bestD < Infinity && bestD < 80 * (p.dashPowWeight / 10)) {
          return vectorToDir(gx - px, gy - py)
        }
      }

      // Target best Nova gem
      const inEnd = t >= p.endgameTick
      const shouldRetarget = !lockValid || (!p.lockTarget && retargetIn <= 0)
      if (shouldRetarget) {
        const distBias = inEnd ? p.endgameDistBias : p.dashDistBias
        const distPow = inEnd ? p.endgameDistPow : p.dashDistPow
        const minHits = inEnd ? p.endgameMinHits : p.dashMinHits
        let bestScore = -1
        let bx = -1
        let by = -1
        for (let i = 0; i < gems.length; i++) {
          const g = gems[i]!
          if (g.kind !== 2) continue
          const dx = g.x - px
          const dy = g.y - py
          const d = Math.sqrt(dx * dx + dy * dy)
          if (inEnd && d > maxReach) continue
          const hits = countHits(g.x, g.y, enemies)
          if (hits < minHits) continue
          const score = hits / Math.pow(d + distBias, distPow)
          if (score > bestScore) {
            bestScore = score
            bx = g.x
            by = g.y
          }
        }
        if (bestScore > 0) {
          lockedKind = 2
          lockedX = bx
          lockedY = by
          retargetIn = p.retargetTicks
        } else {
          lockedKind = -1
        }
      } else if (retargetIn > 0) {
        retargetIn--
      }

      if (lockedKind === 2) {
        return vectorToDir(lockedX - px, lockedY - py)
      }
      // Fallback: move toward global enemy centroid so bullets reach everyone
      if (enemies.length > 0) {
        let sx = 0, sy = 0
        for (let i = 0; i < enemies.length; i++) { sx += enemies[i]!.x; sy += enemies[i]!.y }
        return vectorToDir(sx / enemies.length - px, sy / enemies.length - py)
      }
      return vectorToDir(ARENA_W * 0.5 - px, ARENA_H * 0.5 - py)
    }

    // Phase 1: early survival + rapid power ramp
    let fx = 0, fy = 0
    let cx = 0, cy = 0, cw = 0
    const r2Max = p.enemyRadius * p.enemyRadius
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]!
      if (e.hp <= 0) continue
      const dx = px - e.x
      const dy = py - e.y
      const d2 = dx * dx + dy * dy
      if (d2 > r2Max) continue
      const d = Math.sqrt(d2) + 0.5
      const w = p.enemyWeight * Math.pow(p.enemyRadius / d, p.enemyPower)
      fx += (dx / d) * w
      fy += (dy / d) * w
      cx += e.x * w
      cy += e.y * w
      cw += w
    }
    if (cw > 0 && p.orbitWeight > 0) {
      const mx = px - cx / cw
      const my = py - cy / cw
      const md = Math.sqrt(mx * mx + my * my) + 1e-3
      fx += (-my / md) * p.orbitSign * p.orbitWeight
      fy += (mx / md) * p.orbitSign * p.orbitWeight
    }
    const m = p.wallMargin
    if (px < m) fx += p.wallWeight * ((m - px) / m)
    else if (px > ARENA_W - m) fx -= p.wallWeight * ((px - (ARENA_W - m)) / m)
    if (py < m) fy += p.wallWeight * ((m - py) / m)
    else if (py > ARENA_H - m) fy -= p.wallWeight * ((py - (ARENA_H - m)) / m)
    fx += ((ARENA_W * 0.5 - px) / (ARENA_W * 0.5)) * p.centerPull
    fy += ((ARENA_H * 0.5 - py) / (ARENA_H * 0.5)) * p.centerPull

    let bestScore = 0
    let gxB = 0, gyB = 0
    for (let i = 0; i < gems.length; i++) {
      const g = gems[i]!
      const dx = g.x - px
      const dy = g.y - py
      const d = Math.sqrt(dx * dx + dy * dy) + 2
      let score = 0
      if (g.kind === 1) score = p.earlyPowWeight / d
      else if (g.kind === 0 && hp < p.earlyHealHp * PLAYER_HP) score = p.earlyHealWeight / d
      else if (g.kind === 2) {
        const hits = countHits(g.x, g.y, enemies)
        if (hits >= p.earlyNovaMinHits) score = (p.earlyNovaWeight * hits) / (15 * d)
      }
      if (score > bestScore) {
        bestScore = score
        gxB = dx / d
        gyB = dy / d
      }
    }
    if (bestScore > 0) {
      const pull = Math.min(28, bestScore * 90)
      fx += gxB * pull
      fy += gyB * pull
    }
    return vectorToDir(fx, fy, 0.05)
  }
}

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

function sampleParams(rng: () => number): ChainParams {
  const pick = (lo: number, hi: number) => Math.round((lo + rng() * (hi - lo)) * 100) / 100
  const pickInt = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1))
  return {
    enemyRadius: pick(42, 78),
    enemyWeight: pick(1.2, 2.8),
    enemyPower: pick(1.8, 2.8),
    wallMargin: pick(30, 58),
    wallWeight: pick(10, 22),
    centerPull: pick(1.5, 5.0),
    orbitWeight: pick(2.5, 8.5),
    orbitSign: rng() < 0.5 ? 1 : -1,
    earlyPowWeight: pick(12, 28),
    earlyHealWeight: pick(10, 22),
    earlyHealHp: pick(0.6, 0.9),
    earlyNovaWeight: pick(0, 14),
    earlyNovaMinHits: pickInt(10, 45),
    dashStartTick: pickInt(2000, 4500),
    dashDistBias: pick(2, 40),
    dashDistPow: pick(0.3, 1.8),
    dashMinHits: pickInt(1, 35),
    dashHpFloor: pick(40, 88),
    dashPowTarget: pickInt(20, 110),
    dashPowWeight: pick(5, 22),
    endgameTick: pickInt(4600, 5280),
    endgameDistBias: pick(1, 30),
    endgameDistPow: pick(0.2, 1.6),
    endgameMinHits: pickInt(1, 15),
    endgameReachMargin: pick(0.92, 1.0),
    endgameHealTick: pickInt(5050, 5350),
    bossSafeRadius: pick(24, 65),
    bossOrbitBias: pick(0.2, 2.0),
    lockTarget: rng() < 0.7,
    retargetTicks: pickInt(2, 25),
  }
}

function mutate(base: ChainParams, rng: () => number, sc: number): ChainParams {
  const j = (v: number, sp: number, lo: number, hi: number) =>
    rng() > 0.45 ? v : Math.round(Math.max(lo, Math.min(hi, v + (rng() * 2 - 1) * sp * sc)) * 100) / 100
  const ji = (v: number, sp: number, lo: number, hi: number) =>
    rng() > 0.45 ? v : Math.max(lo, Math.min(hi, Math.round(v + (rng() * 2 - 1) * sp * sc)))
  return {
    enemyRadius: j(base.enemyRadius, 12, 30, 90),
    enemyWeight: j(base.enemyWeight, 0.7, 0.6, 4.0),
    enemyPower: j(base.enemyPower, 0.4, 1.2, 3.4),
    wallMargin: j(base.wallMargin, 10, 18, 70),
    wallWeight: j(base.wallWeight, 5, 5, 28),
    centerPull: j(base.centerPull, 1.4, 0, 8),
    orbitWeight: j(base.orbitWeight, 2.0, 0, 12),
    orbitSign: rng() < 0.08 ? -base.orbitSign : base.orbitSign,
    earlyPowWeight: j(base.earlyPowWeight, 6, 4, 36),
    earlyHealWeight: j(base.earlyHealWeight, 5, 4, 30),
    earlyHealHp: j(base.earlyHealHp, 0.1, 0.4, 0.98),
    earlyNovaWeight: j(base.earlyNovaWeight, 5, 0, 24),
    earlyNovaMinHits: ji(base.earlyNovaMinHits, 12, 5, 80),
    dashStartTick: ji(base.dashStartTick, 450, 1400, 5000),
    dashDistBias: j(base.dashDistBias, 12, 0.5, 60),
    dashDistPow: j(base.dashDistPow, 0.4, 0.05, 2.5),
    dashMinHits: ji(base.dashMinHits, 10, 1, 60),
    dashHpFloor: j(base.dashHpFloor, 14, 25, 95),
    dashPowTarget: ji(base.dashPowTarget, 25, 10, 180),
    dashPowWeight: j(base.dashPowWeight, 5, 0, 30),
    endgameTick: ji(base.endgameTick, 180, 4000, 5360),
    endgameDistBias: j(base.endgameDistBias, 10, 0.5, 50),
    endgameDistPow: j(base.endgameDistPow, 0.4, 0.05, 2.2),
    endgameMinHits: ji(base.endgameMinHits, 5, 1, 30),
    endgameReachMargin: j(base.endgameReachMargin, 0.05, 0.85, 1.05),
    endgameHealTick: ji(base.endgameHealTick, 100, 4700, 5380),
    bossSafeRadius: j(base.bossSafeRadius, 12, 16, 90),
    bossOrbitBias: j(base.bossOrbitBias, 0.6, 0, 4),
    lockTarget: rng() < 0.08 ? !base.lockTarget : base.lockTarget,
    retargetTicks: ji(base.retargetTicks, 8, 1, 45),
  }
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a.startsWith("--")) {
      const k = a.slice(2)
      const v = argv[i + 1]
      if (v !== undefined && !v.startsWith("--")) { out[k] = v; i++ } else out[k] = "1"
    }
  }
  return out
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const mode = args.mode || "search"
  const seed = Number(args.seed || "42")
  const offset = Number(args.offset || "0")
  const count = Number(args.count || "32")
  const scale = Number(args.scale || "0.5")
  const outPath = args.out!

  if (mode === "search" || mode === "polish") {
    const bases: ChainParams[] = mode === "polish" ? JSON.parse(readFileSync(args.in!, "utf8")) : []
    const rows: any[] = []
    for (let i = 0; i < count; i++) {
      const idx = offset + i
      const rng = mulberry32(seed * 300007 + idx * 9973 + (mode === "polish" ? Math.round(scale * 9999) : 111))
      const p = mode === "polish"
        ? (i === 0 && offset === 0 ? bases[0]! : mutate(bases[idx % bases.length]!, rng, scale))
        : sampleParams(rng)
      const r = await runEpisode(seed, makeChainPolicy(p), LOOP_TICKS, OVERDRIVE)
      rows.push({ idx, kills: r.kills, finalEnemies: r.finalEnemies, hp: r.playerHp, pow: r.playerPow, bossDown: r.bossDown, survived: r.survived, ticks: r.ticks, params: p })
    }
    rows.sort((a, b) => {
      const av = a.survived && a.bossDown && a.hp === 100 && a.ticks === LOOP_TICKS ? 1 : 0
      const bv = b.survived && b.bossDown && b.hp === 100 && b.ticks === LOOP_TICKS ? 1 : 0
      if (av !== bv) return bv - av
      if (a.survived !== b.survived) return a.survived ? -1 : 1
      if (a.bossDown !== b.bossDown) return a.bossDown ? -1 : 1
      if (b.kills !== a.kills) return b.kills - a.kills
      return b.hp - a.hp
    })
    writeFileSync(outPath, JSON.stringify({ seed, mode, offset, count, top: rows.slice(0, 8) }, null, 2))
    const b = rows[0]!
    console.log(`[chain-${mode} s${seed} ${offset}+${count}] best kills=${b.kills} rem=${b.finalEnemies} hp=${b.hp} pow=${b.pow} boss=${b.bossDown} surv=${b.survived}`)
  } else if (mode === "verify") {
    const p: ChainParams = JSON.parse(readFileSync(args.in!, "utf8"))
    const outDir = args.outdir || "/tmp/open-tas-ext-batch37-work/runs_v2"
    mkdirSync(outDir, { recursive: true })
    const r1 = await runEpisode(seed, makeChainPolicy(p), LOOP_TICKS, OVERDRIVE)
    const r2 = await replayEpisode(seed, r1.actionsRle, LOOP_TICKS, OVERDRIVE)
    for (const [k, a, b] of [
      ["ticks", r1.ticks, r2.ticks],
      ["survived", r1.survived, r2.survived],
      ["dead", r1.dead, r2.dead],
      ["bossDown", r1.bossDown, r2.bossDown],
      ["kills", r1.kills, r2.kills],
      ["playerHp", r1.playerHp, r2.playerHp],
      ["playerPow", r1.playerPow, r2.playerPow],
      ["fnvHashHex", r1.fnvHashHex, r2.fnvHashHex],
      ["actionsSha256", r1.actionsSha256, r2.actionsSha256],
      ["determinismHash", r1.determinismHash, r2.determinismHash],
    ] as const) {
      if (a !== b) throw new Error(`Double-run mismatch [${k}]: ${a} vs ${b}`)
    }
    const fileName = `ext_js_ecsia_echo_survivors_s${seed}_tas_v2.json`
    const payload = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: LEVEL_ID,
      rng_seed: r1.seed,
      tick_rate_hz: TICKS_PER_SECOND,
      actions: r1.actionsRle,
      final_score: r1.kills,
      frames_or_moves: r1.ticks,
      metric_label: "kills",
      higher_is_better: true,
      determinism_hash: r1.determinismHash,
      agent_id: "tas_nova_chain_v2",
      verified_at: new Date().toISOString(),
      verified_double_run: true,
      notes: "Echo Survivors (andymai/ecsia demo) v2 high-kill TAS polish: 3-phase power-ramp -> target-locked nova-chain dashing -> endgame reachable nova sweep @ 60 Hz.",
      extra: {
        encoding: "rle_dir_count",
        overdrive: r1.overdrive,
        survived_90s: r1.survived,
        dead: r1.dead,
        boss_down: r1.bossDown,
        boss_hp_remaining: r1.bossHpRemaining,
        ticks_survived: r1.ticks,
        max_ticks: LOOP_TICKS,
        kills: r1.kills,
        player_hp: r1.playerHp,
        player_pow: r1.playerPow,
        final_enemies: r1.finalEnemies,
        fnv_state_hash: r1.fnvHashHex,
        actions_sha256: r1.actionsSha256,
        rle_runs: r1.actionsRle.length,
        version: "v2",
        search_trials_total: Number(args.trials || "0"),
        solver_params: p,
      },
    }
    writeFileSync(join(outDir, fileName), JSON.stringify(payload, null, 2) + "\n")
    console.log(JSON.stringify({
      file: fileName, seed, agent_id: payload.agent_id, ticks: r1.ticks,
      survived: r1.survived, boss_down: r1.bossDown, kills: r1.kills,
      final_enemies: r1.finalEnemies, player_hp: r1.playerHp, player_pow: r1.playerPow,
      rle_runs: r1.actionsRle.length, fnv_state_hash: r1.fnvHashHex,
      actions_sha256: r1.actionsSha256, determinism_hash: r1.determinismHash,
      verified_double_run: true,
    }, null, 2))
  }
}

main().catch((err) => { console.error(err); process.exit(1) })
