import { createHash } from 'node:crypto'
import { read } from '@ecsia/kit'
import { buildLife, LOOP_TICKS } from '/tmp/open-tas-ext-batch37/andymai__ecsia/demo/src/sim/world.js'
import {
  ARENA_H,
  ARENA_W,
  BOSS_TICK,
  COHORTS,
  DIR_X,
  DIR_Y,
  PLAYER_HP,
  TICKS_PER_SECOND,
} from '/tmp/open-tas-ext-batch37/andymai__ecsia/demo/src/sim/shared.js'

export { ARENA_W, ARENA_H, BOSS_TICK, LOOP_TICKS, PLAYER_HP, TICKS_PER_SECOND, DIR_X, DIR_Y }

export interface PlayerObs {
  x: number
  y: number
  hp: number
  pow: number
  cd: number
  inv: number
}

export interface EnemyObs {
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  kind: number
}

export interface GemObs {
  x: number
  y: number
  kind: number
}

export interface BossObs {
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  active: boolean
}

export interface Obs {
  tick: number
  player: PlayerObs
  enemies: EnemyObs[]
  gems: GemObs[]
  boss: BossObs | null
}

export type RleRun = [dir: number, count: number]

export interface EpisodeResult {
  seed: number
  overdrive: number
  ticks: number
  survived: boolean
  dead: boolean
  bossDown: boolean
  bossHpRemaining: number
  kills: number
  playerHp: number
  playerPow: number
  finalEnemies: number
  fnvHash: number
  fnvHashHex: string
  actionsRle: RleRun[]
  actionsSha256: string
  determinismHash: string
  wallMs: number
}

export function rleEncode(dirs: Uint8Array, length: number): RleRun[] {
  const out: RleRun[] = []
  let i = 0
  while (i < length) {
    const d = dirs[i]!
    let count = 1
    while (i + count < length && dirs[i + count] === d) count++
    out.push([d, count])
    i += count
  }
  return out
}

export function rleDecode(rle: RleRun[]): Uint8Array {
  let total = 0
  for (const [, c] of rle) total += c
  const out = new Uint8Array(total)
  let at = 0
  for (const [d, c] of rle) {
    out.fill(d, at, at + c)
    at += c
  }
  return out
}

export function sha256Hex(input: string | Uint8Array): string {
  return 'sha256:' + createHash('sha256').update(input).digest('hex')
}

export function computeDeterminismHash(params: {
  seed: number
  overdrive: number
  ticks: number
  kills: number
  bossDown: boolean
  survived: boolean
  playerHp: number
  playerPow: number
  fnvHashHex: string
  actionsSha256: string
}): string {
  const canonical = JSON.stringify({
    seed: params.seed,
    overdrive: params.overdrive,
    ticks: params.ticks,
    kills: params.kills,
    bossDown: params.bossDown,
    survived: params.survived,
    playerHp: params.playerHp,
    playerPow: params.playerPow,
    fnvHashHex: params.fnvHashHex,
    actionsSha256: params.actionsSha256,
  })
  return sha256Hex(canonical)
}

function readObs(
  life: ReturnType<typeof buildLife>,
  tick: number,
  collectEnemies: boolean,
): Obs {
  const { world, defs } = life
  let player: PlayerObs = { x: ARENA_W / 2, y: ARENA_H / 2, hp: 0, pow: 0, cd: 0, inv: 0 }
  for (const e of world.query(read(defs.Player)) as Iterable<{
    player: PlayerObs
  }>) {
    player = {
      x: e.player.x,
      y: e.player.y,
      hp: e.player.hp,
      pow: e.player.pow,
      cd: e.player.cd,
      inv: e.player.inv,
    }
    break
  }

  const enemies: EnemyObs[] = []
  if (collectEnemies) {
    for (let c = 0; c < COHORTS; c++) {
      const q = world.query(read(defs.EPos[c]!), read(defs.EVel[c]!), read(defs.EMeta))
      q.eachChunk((chunk) => {
        const xs = chunk.column(defs.EPos[c]!, 'x') as Float32Array
        const ys = chunk.column(defs.EPos[c]!, 'y') as Float32Array
        const vxs = chunk.column(defs.EVel[c]!, 'vx') as Float32Array
        const vys = chunk.column(defs.EVel[c]!, 'vy') as Float32Array
        const hps = chunk.column(defs.EMeta, 'hp') as Float32Array
        const kinds = chunk.column(defs.EMeta, 'kind') as Int32Array
        const n = chunk.count
        for (let r = 0; r < n; r++) {
          enemies.push({
            x: xs[r]!,
            y: ys[r]!,
            vx: vxs[r]!,
            vy: vys[r]!,
            hp: hps[r]!,
            kind: kinds[r]!,
          })
        }
      })
    }
  }

  const gems: GemObs[] = []
  if (collectEnemies) {
    const gq = world.query(read(defs.Gem))
    gq.eachChunk((chunk) => {
      const xs = chunk.column(defs.Gem, 'x') as Float32Array
      const ys = chunk.column(defs.Gem, 'y') as Float32Array
      const kinds = chunk.column(defs.Gem, 'kind') as Int32Array
      const n = chunk.count
      for (let r = 0; r < n; r++) {
        gems.push({ x: xs[r]!, y: ys[r]!, kind: kinds[r]! })
      }
    })
  }

  let boss: BossObs | null = null
  for (const e of world.query(read(defs.Boss)) as Iterable<{
    boss: { x: number; y: number; vx: number; vy: number; hp: number; active: number }
  }>) {
    boss = {
      x: e.boss.x,
      y: e.boss.y,
      vx: e.boss.vx,
      vy: e.boss.vy,
      hp: e.boss.hp,
      active: e.boss.active !== 0,
    }
    break
  }

  return { tick, player, enemies, gems, boss }
}

export async function runEpisode(
  seed: number,
  policy: (obs: Obs) => number,
  maxTicks = LOOP_TICKS,
  overdrive = 1,
): Promise<EpisodeResult> {
  const t0 = performance.now()
  const record = new Uint8Array(maxTicks + 1)
  let nextDir = 0

  const life = buildLife({
    seed,
    streams: [],
    liveDir: () => nextDir,
    record,
    overdrive,
    threaded: false,
    workers: 1,
  })

  let ticks = 0
  let dead = false
  try {
    for (let t = 0; t < maxTicks; t++) {
      const obs = readObs(life, t, true)
      if (obs.player.hp <= 0) {
        dead = true
        break
      }
      nextDir = policy(obs)
      if (nextDir < 0 || nextDir > 8) nextDir = 0
      life.step()
      ticks = t + 1
      if (life.ctx.liveDead) {
        dead = true
        break
      }
    }
    const endObs = readObs(life, ticks, false)
    const survived = !dead && ticks >= maxTicks && endObs.player.hp > 0
    const fnvHash = life.hash() >>> 0
    const fnvHashHex = '0x' + fnvHash.toString(16).padStart(8, '0')
    const recordedLen = ticks
    const recordedSlice = record.subarray(1, recordedLen + 1)
    const actionsRle = rleEncode(recordedSlice, recordedLen)
    const actionsSha256 = sha256Hex(recordedSlice)
    const playerHp = Math.round(endObs.player.hp * 1000) / 1000
    const playerPow = Math.round(endObs.player.pow * 1000) / 1000
    const bossHpRemaining = endObs.boss ? Math.max(0, Math.round(endObs.boss.hp * 100) / 100) : -1
    const kills = life.ctx.kills
    const bossDown = life.ctx.bossDown
    const counts = life.counts()
    const determinismHash = computeDeterminismHash({
      seed,
      overdrive,
      ticks,
      kills,
      bossDown,
      survived,
      playerHp,
      playerPow,
      fnvHashHex,
      actionsSha256,
    })
    return {
      seed,
      overdrive,
      ticks,
      survived,
      dead,
      bossDown,
      bossHpRemaining,
      kills,
      playerHp,
      playerPow,
      finalEnemies: counts.enemies,
      fnvHash,
      fnvHashHex,
      actionsRle,
      actionsSha256,
      determinismHash,
      wallMs: Math.round((performance.now() - t0) * 10) / 10,
    }
  } finally {
    await life.dispose()
  }
}

export async function replayEpisode(
  seed: number,
  actionsRle: RleRun[],
  maxTicks = LOOP_TICKS,
  overdrive = 1,
): Promise<EpisodeResult> {
  const t0 = performance.now()
  const stream = rleDecode(actionsRle)
  const targetTicks = Math.min(stream.length, maxTicks)
  const paddedStream = new Uint8Array(stream.length + 1)
  paddedStream.set(stream, 1)

  // Native Echo Survivors replay mode: liveDir=null, streams=[paddedStream], echoes = 1-1 = 0
  const life = buildLife({
    seed,
    streams: [paddedStream],
    liveDir: null,
    record: null,
    overdrive,
    threaded: false,
    workers: 1,
  })

  let ticks = 0
  let dead = false
  try {
    for (let t = 0; t < targetTicks; t++) {
      life.step()
      ticks = t + 1
      const obs = readObs(life, ticks, false)
      if (obs.player.hp <= 0) {
        dead = true
        break
      }
    }
    const endObs = readObs(life, ticks, false)
    const survived = !dead && ticks >= maxTicks && endObs.player.hp > 0
    const fnvHash = life.hash() >>> 0
    const fnvHashHex = '0x' + fnvHash.toString(16).padStart(8, '0')
    const actionsSha256 = sha256Hex(stream.subarray(0, ticks))
    const playerHp = Math.round(endObs.player.hp * 1000) / 1000
    const playerPow = Math.round(endObs.player.pow * 1000) / 1000
    const bossHpRemaining = endObs.boss ? Math.max(0, Math.round(endObs.boss.hp * 100) / 100) : -1
    const kills = life.ctx.kills
    const bossDown = life.ctx.bossDown
    const counts = life.counts()
    const determinismHash = computeDeterminismHash({
      seed,
      overdrive,
      ticks,
      kills,
      bossDown,
      survived,
      playerHp,
      playerPow,
      fnvHashHex,
      actionsSha256,
    })
    return {
      seed,
      overdrive,
      ticks,
      survived,
      dead,
      bossDown,
      bossHpRemaining,
      kills,
      playerHp,
      playerPow,
      finalEnemies: counts.enemies,
      fnvHash,
      fnvHashHex,
      actionsRle,
      actionsSha256,
      determinismHash,
      wallMs: Math.round((performance.now() - t0) * 10) / 10,
    }
  } finally {
    await life.dispose()
  }
}
