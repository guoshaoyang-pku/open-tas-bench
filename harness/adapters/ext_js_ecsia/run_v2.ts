import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LOOP_TICKS,
  TICKS_PER_SECOND,
  replayEpisode,
  runEpisode,
} from './adapter.js'
import type { EpisodeResult } from './adapter.js'
import { V2_SEED_PARAMS, makeTasV2 } from './solvers_v2.js'
import type { KiteV2Params } from './solvers_v2.js'

const COMMIT_SHA = '66c01811'
const GAME_ID = 'ext_js_ecsia'
const LEVEL_ID = 'echo_survivors_loop90s'
const OVERDRIVE = 1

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

export function isBetterStrict(a: EpisodeResult, b: EpisodeResult): boolean {
  const aValid = a.survived && a.bossDown && a.playerHp === 100 && a.ticks === LOOP_TICKS
  const bValid = b.survived && b.bossDown && b.playerHp === 100 && b.ticks === LOOP_TICKS
  if (aValid !== bValid) return aValid
  if (a.survived !== b.survived) return a.survived
  if (a.bossDown !== b.bossDown) return a.bossDown
  if (a.ticks !== b.ticks) return a.ticks > b.ticks
  if (a.kills !== b.kills) return a.kills > b.kills
  if (a.playerHp !== b.playerHp) return a.playerHp > b.playerHp
  return a.playerPow > b.playerPow
}

function sampleRandomParams(rng: () => number): KiteV2Params {
  const pick = (lo: number, hi: number) => Math.round((lo + rng() * (hi - lo)) * 100) / 100
  const pickInt = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1))
  return {
    enemyRadius: pick(28, 72),
    enemyWeight: pick(0.8, 3.0),
    enemyPower: pick(1.4, 3.0),
    wallMargin: pick(22, 62),
    wallWeight: pick(6, 22),
    centerPull: pick(0.5, 6.5),
    orbitWeight: pick(0.5, 9.0),
    orbitSign: rng() < 0.5 ? 1 : -1,
    hordeCentroidPull: pick(0.0, 5.5),
    commitTicks: pickInt(1, 3),
    dangerRadius: pick(16, 34),
    dangerCount: pickInt(1, 5),
    dangerPanicWeight: pick(10, 32),
    bossRadius: pick(42, 110),
    bossWeight: pick(2.5, 9.0),
    bossOrbitWeight: pick(0.5, 7.5),
    bossApproachWeight: pick(0.0, 7.0),
    bossApproachRange: pick(120, 260),
    targetPow: pickInt(35, 160),
    gemPowerEarlyWeight: pick(8, 28),
    gemPowerLateWeight: pick(0.5, 14),
    gemHealWeight: pick(8, 24),
    gemHealHpThresh: pick(0.55, 0.94),
    gemHealEndgameTick: pickInt(4800, 5320),
    gemRange: pick(140, 290),
    novaAvoidRadius: pick(0, 30),
    novaAvoidWeight: pick(0, 24),
    novaAvoidMinHits: pickInt(5, 40),
    midNovaMinHits: pickInt(12, 70),
    midNovaWeight: pick(4, 22),
    novaHarvestTick: pickInt(4000, 5200),
    novaHarvestWeight: pick(1.5, 8.0),
    novaHarvestDistBias: pick(4, 32),
    novaHarvestMinHits: pickInt(1, 14),
    finalNovaTick: pickInt(5100, 5360),
    finalNovaWeight: pick(4.0, 20.0),
    novaReachMargin: pick(0.88, 1.0),
  }
}

function mutateParams(base: KiteV2Params, rng: () => number, scale: number): KiteV2Params {
  const jitter = (val: number, span: number, lo: number, hi: number) => {
    if (rng() > 0.45) return val
    const nv = val + (rng() * 2 - 1) * span * scale
    return Math.round(Math.max(lo, Math.min(hi, nv)) * 100) / 100
  }
  const jitterInt = (val: number, span: number, lo: number, hi: number) => {
    if (rng() > 0.45) return val
    const nv = Math.round(val + (rng() * 2 - 1) * span * scale)
    return Math.max(lo, Math.min(hi, nv))
  }
  return {
    enemyRadius: jitter(base.enemyRadius, 14, 20, 88),
    enemyWeight: jitter(base.enemyWeight, 0.8, 0.5, 4.0),
    enemyPower: jitter(base.enemyPower, 0.5, 1.1, 3.5),
    wallMargin: jitter(base.wallMargin, 12, 16, 70),
    wallWeight: jitter(base.wallWeight, 6, 4, 28),
    centerPull: jitter(base.centerPull, 1.8, 0, 9.0),
    orbitWeight: jitter(base.orbitWeight, 2.5, 0, 12.0),
    orbitSign: rng() < 0.08 ? -base.orbitSign : base.orbitSign,
    hordeCentroidPull: jitter(base.hordeCentroidPull, 1.8, 0, 8.0),
    commitTicks: jitterInt(base.commitTicks, 1, 1, 3),
    dangerRadius: jitter(base.dangerRadius, 6, 12, 40),
    dangerCount: jitterInt(base.dangerCount, 1, 1, 6),
    dangerPanicWeight: jitter(base.dangerPanicWeight, 8, 6, 40),
    bossRadius: jitter(base.bossRadius, 20, 32, 130),
    bossWeight: jitter(base.bossWeight, 2.5, 1.5, 12.0),
    bossOrbitWeight: jitter(base.bossOrbitWeight, 2.2, 0, 10.0),
    bossApproachWeight: jitter(base.bossApproachWeight, 2.2, 0, 10.0),
    bossApproachRange: jitter(base.bossApproachRange, 40, 80, 300),
    targetPow: jitterInt(base.targetPow, 35, 15, 350),
    gemPowerEarlyWeight: jitter(base.gemPowerEarlyWeight, 7, 4, 36),
    gemPowerLateWeight: jitter(base.gemPowerLateWeight, 5, 0, 20),
    gemHealWeight: jitter(base.gemHealWeight, 6, 4, 30),
    gemHealHpThresh: jitter(base.gemHealHpThresh, 0.12, 0.45, 0.98),
    gemHealEndgameTick: jitterInt(base.gemHealEndgameTick, 200, 4400, 5360),
    gemRange: jitter(base.gemRange, 45, 100, 340),
    novaAvoidRadius: jitter(base.novaAvoidRadius, 10, 0, 42),
    novaAvoidWeight: jitter(base.novaAvoidWeight, 8, 0, 34),
    novaAvoidMinHits: jitterInt(base.novaAvoidMinHits, 12, 2, 65),
    midNovaMinHits: jitterInt(base.midNovaMinHits, 18, 6, 120),
    midNovaWeight: jitter(base.midNovaWeight, 6, 0, 30),
    novaHarvestTick: jitterInt(base.novaHarvestTick, 350, 3000, 5300),
    novaHarvestWeight: jitter(base.novaHarvestWeight, 2.2, 0.5, 14.0),
    novaHarvestDistBias: jitter(base.novaHarvestDistBias, 10, 1, 50),
    novaHarvestMinHits: jitterInt(base.novaHarvestMinHits, 4, 1, 24),
    finalNovaTick: jitterInt(base.finalNovaTick, 120, 4800, 5385),
    finalNovaWeight: jitter(base.finalNovaWeight, 6, 2.0, 30.0),
    novaReachMargin: jitter(base.novaReachMargin, 0.08, 0.8, 1.05),
  }
}

function assertReplayMatch(label: string, r1: EpisodeResult, r2: EpisodeResult): void {
  const checks: [string, unknown, unknown][] = [
    ['ticks', r1.ticks, r2.ticks],
    ['survived', r1.survived, r2.survived],
    ['dead', r1.dead, r2.dead],
    ['bossDown', r1.bossDown, r2.bossDown],
    ['kills', r1.kills, r2.kills],
    ['playerHp', r1.playerHp, r2.playerHp],
    ['playerPow', r1.playerPow, r2.playerPow],
    ['fnvHashHex', r1.fnvHashHex, r2.fnvHashHex],
    ['actionsSha256', r1.actionsSha256, r2.actionsSha256],
    ['determinismHash', r1.determinismHash, r2.determinismHash],
  ]
  for (const [k, a, b] of checks) {
    if (a !== b) {
      throw new Error(`Double-run mismatch [${label}] on ${k}: run1=${String(a)} vs run2=${String(b)}`)
    }
  }
}

function buildReplayJson(
  agentId: string,
  res: EpisodeResult,
  extraMeta: Record<string, unknown>,
) {
  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: LEVEL_ID,
    rng_seed: res.seed,
    tick_rate_hz: TICKS_PER_SECOND,
    actions: res.actionsRle,
    final_score: res.kills,
    frames_or_moves: res.ticks,
    metric_label: 'kills',
    higher_is_better: true,
    determinism_hash: res.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: 'Echo Survivors (andymai/ecsia demo) v2 high-kill TAS polish: nova-gem conservation + endgame harvest + horde-centroid positioning + boss focus @ 60 Hz.',
    extra: {
      encoding: 'rle_dir_count',
      overdrive: res.overdrive,
      survived_90s: res.survived,
      dead: res.dead,
      boss_down: res.bossDown,
      boss_hp_remaining: res.bossHpRemaining,
      ticks_survived: res.ticks,
      max_ticks: LOOP_TICKS,
      kills: res.kills,
      player_hp: res.playerHp,
      player_pow: res.playerPow,
      final_enemies: res.finalEnemies,
      fnv_state_hash: res.fnvHashHex,
      actions_sha256: res.actionsSha256,
      rle_runs: res.actionsRle.length,
      ...extraMeta,
    },
  }
}

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a.startsWith('--')) {
      const k = a.slice(2)
      const v = argv[i + 1]
      if (v !== undefined && !v.startsWith('--')) {
        out[k] = v
        i++
      } else {
        out[k] = '1'
      }
    }
  }
  return out
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const mode = args.mode || 'search'
  const seed = Number(args.seed || '42')
  const offset = Number(args.offset || '0')
  const count = Number(args.count || '32')
  const scale = Number(args.scale || '0.6')
  const outPath = args.out || `/tmp/open-tas-ext-batch37-work/ext_js_ecsia_v2/out_${mode}_s${seed}_${offset}.json`

  if (mode === 'search') {
    const results: Array<{ idx: number; kills: number; finalEnemies: number; hp: number; pow: number; bossDown: boolean; survived: boolean; ticks: number; params: KiteV2Params }> = []
    for (let i = 0; i < count; i++) {
      const idx = offset + i
      const rng = mulberry32(seed * 100003 + idx * 7919 + 424242)
      const p = idx < V2_SEED_PARAMS.length ? V2_SEED_PARAMS[idx]! : sampleRandomParams(rng)
      const r = await runEpisode(seed, makeTasV2(p), LOOP_TICKS, OVERDRIVE)
      results.push({
        idx,
        kills: r.kills,
        finalEnemies: r.finalEnemies,
        hp: r.playerHp,
        pow: r.playerPow,
        bossDown: r.bossDown,
        survived: r.survived,
        ticks: r.ticks,
        params: p,
      })
    }
    results.sort((a, b) => {
      const av = a.survived && a.bossDown && a.hp === 100 && a.ticks === LOOP_TICKS ? 1 : 0
      const bv = b.survived && b.bossDown && b.hp === 100 && b.ticks === LOOP_TICKS ? 1 : 0
      if (av !== bv) return bv - av
      if (a.survived !== b.survived) return a.survived ? -1 : 1
      if (a.bossDown !== b.bossDown) return a.bossDown ? -1 : 1
      if (b.kills !== a.kills) return b.kills - a.kills
      return b.hp - a.hp
    })
    writeFileSync(outPath, JSON.stringify({ seed, mode, offset, count, top: results.slice(0, 8) }, null, 2))
    const best = results[0]!
    console.log(`[search s${seed} ${offset}+${count}] best kills=${best.kills} rem=${best.finalEnemies} hp=${best.hp} pow=${best.pow} boss=${best.bossDown} surv=${best.survived} idx=${best.idx}`)
  } else if (mode === 'polish') {
    const inPath = args.in!
    const bases: KiteV2Params[] = JSON.parse(readFileSync(inPath, 'utf8'))
    const results: Array<{ idx: number; baseIdx: number; kills: number; finalEnemies: number; hp: number; pow: number; bossDown: boolean; survived: boolean; ticks: number; params: KiteV2Params }> = []
    for (let i = 0; i < count; i++) {
      const idx = offset + i
      const baseIdx = idx % bases.length
      const rng = mulberry32(seed * 200003 + idx * 12347 + Math.round(scale * 1000))
      const p = i === 0 && offset === 0 ? bases[baseIdx]! : mutateParams(bases[baseIdx]!, rng, scale)
      const r = await runEpisode(seed, makeTasV2(p), LOOP_TICKS, OVERDRIVE)
      results.push({
        idx,
        baseIdx,
        kills: r.kills,
        finalEnemies: r.finalEnemies,
        hp: r.playerHp,
        pow: r.playerPow,
        bossDown: r.bossDown,
        survived: r.survived,
        ticks: r.ticks,
        params: p,
      })
    }
    results.sort((a, b) => {
      const av = a.survived && a.bossDown && a.hp === 100 && a.ticks === LOOP_TICKS ? 1 : 0
      const bv = b.survived && b.bossDown && b.hp === 100 && b.ticks === LOOP_TICKS ? 1 : 0
      if (av !== bv) return bv - av
      if (a.survived !== b.survived) return a.survived ? -1 : 1
      if (a.bossDown !== b.bossDown) return a.bossDown ? -1 : 1
      if (b.kills !== a.kills) return b.kills - a.kills
      return b.hp - a.hp
    })
    writeFileSync(outPath, JSON.stringify({ seed, mode, offset, count, scale, top: results.slice(0, 8) }, null, 2))
    const best = results[0]!
    console.log(`[polish s${seed} ${offset}+${count} sc=${scale}] best kills=${best.kills} rem=${best.finalEnemies} hp=${best.hp} pow=${best.pow} boss=${best.bossDown} surv=${best.survived} base=${best.baseIdx}`)
  } else if (mode === 'verify') {
    const inPath = args.in!
    const outDir = args.outdir || '/tmp/open-tas-ext-batch37-work/runs_v2'
    const agentId = args.agent || 'tas_nova_harvest_v2'
    const totalTrials = Number(args.trials || '0')
    mkdirSync(outDir, { recursive: true })
    const p: KiteV2Params = JSON.parse(readFileSync(inPath, 'utf8'))
    const r1 = await runEpisode(seed, makeTasV2(p), LOOP_TICKS, OVERDRIVE)
    const r2 = await replayEpisode(seed, r1.actionsRle, LOOP_TICKS, OVERDRIVE)
    assertReplayMatch(`v2_s${seed}`, r1, r2)
    const fileName = `ext_js_ecsia_echo_survivors_s${seed}_tas_v2.json`
    writeFileSync(
      join(outDir, fileName),
      JSON.stringify(
        buildReplayJson(agentId, r1, {
          version: 'v2',
          search_trials_total: totalTrials,
          solver_params: p,
        }),
        null,
        2,
      ) + '\n',
    )
    console.log(JSON.stringify({
      file: fileName,
      seed,
      agent_id: agentId,
      ticks: r1.ticks,
      survived: r1.survived,
      boss_down: r1.bossDown,
      kills: r1.kills,
      final_enemies: r1.finalEnemies,
      player_hp: r1.playerHp,
      player_pow: r1.playerPow,
      rle_runs: r1.actionsRle.length,
      fnv_state_hash: r1.fnvHashHex,
      actions_sha256: r1.actionsSha256,
      determinism_hash: r1.determinismHash,
      verified_double_run: true,
      wall_ms: r1.wallMs,
      replay_wall_ms: r2.wallMs,
    }, null, 2))
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
