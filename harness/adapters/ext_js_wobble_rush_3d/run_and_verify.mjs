import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import {
  COMMIT_SHA,
  FLAG_DIVE_PRESSED,
  FLAG_JUMP_HELD,
  FLAG_JUMP_PRESSED,
  GAME_ID,
  TICK_RATE_HZ,
  UPSTREAM_REPO,
  encodeAction,
  replayActions,
  round3,
} from "./adapter.mjs"
import {
  FIXED_STEP_SEC,
  SUNRISE_SCRAMBLE,
  createNpcRacers,
  createRunner,
  createWorldSnapshot,
  npcInput,
  stepRunner,
  updateNpcProgress,
} from "./core/wobble_rush_3d.mjs"

const here = dirname(fileURLToPath(import.meta.url))
const runsDir = join(here, "runs")
const course = SUNRISE_SCRAMBLE
const verifiedAt = new Date().toISOString()

const SCENARIOS = [
  { seed: 0, startTimeSec: 0.0, tag: "s0" },
  { seed: 42, startTimeSec: 1.4, tag: "s42" },
  { seed: 99, startTimeSec: 2.9, tag: "s99" },
]

function runBaselineNpc({ seed, startTimeSec, maxTicks = 4000 }) {
  const npc = createNpcRacers(course, seed, 1)[0]
  const sim = createRunner(course.spawn, course.spawnYaw)
  const actions = []
  for (let tick = 0; tick < maxTicks; tick++) {
    const timeSec = startTimeSec + tick * FIXED_STEP_SEC
    const world = createWorldSnapshot(course, timeSec)
    const rawInput = npcInput(npc, sim, course, world, timeSec)
    const enc = encodeAction(rawInput)
    actions.push(enc)
    const cpObj = course.checkpoints.find((c) => c.index === sim.checkpoint)
    const respawnPoint = cpObj ? cpObj.respawn : course.spawn
    const decInput = {
      forward: enc[0],
      strafe: enc[1],
      jumpHeld: (enc[2] & FLAG_JUMP_HELD) !== 0,
      jumpPressed: (enc[2] & FLAG_JUMP_PRESSED) !== 0,
      divePressed: (enc[2] & FLAG_DIVE_PRESSED) !== 0,
      cameraYaw: 0,
    }
    const events = stepRunner(sim, decInput, world, FIXED_STEP_SEC, respawnPoint)
    updateNpcProgress(npc, sim, course, FIXED_STEP_SEC)
    if (events.some((e) => e.kind === "finish")) break
  }
  return { actions, npcName: npc.name, npcSkill: round3(npc.skill) }
}

/**
 * Deterministic pre-computed world snapshot table for fast search.
 * Pure caching of createWorldSnapshot(course, startTimeSec + tick * FIXED_STEP_SEC).
 */
function buildWorldCache(startTimeSec, maxTicks) {
  const worlds = new Array(maxTicks)
  for (let t = 0; t < maxTicks; t++) {
    worlds[t] = createWorldSnapshot(course, startTimeSec + t * FIXED_STEP_SEC)
  }
  return worlds
}

/**
 * Parameterized jump+dive momentum-stacking policy.
 * Chains dives at cooldown intervals while airborne to minimize airFriction
 * losses and stack +13.5 m/s per dive across Sunrise Scramble with 0 falls,
 * 0 deaths, and 0 hits.
 */
function simPolicy({ worlds, params, maxTicks = 420, record = false, abortOnHit = true }) {
  const {
    startJumpTick = 4,
    firstDiveTick = 4,
    diveGapExtra = 0,
    diveDelaySeq = null,
    aimX = 7.5,
    aimZ = 146.5,
    airJumpHoldMax = 40,
    jumpHoldFromTick = 0,
    cutJumpAtZ = 999,
    diveStopAtZ = 999,
    maxDiveCount = 20,
    steerOffsetX = 0,
    steerUntilZ = 0,
  } = params

  const sim = createRunner(course.spawn, course.spawnYaw)
  const actions = record ? [] : null
  let finished = false
  let falls = 0
  let hits = 0
  let bounces = 0
  let diveCount = 0
  let jumpRiseTicks = 0
  let nextDiveAllowedTick = firstDiveTick

  for (let tick = 0; tick < maxTicks; tick++) {
    const world = worlds[tick]
    const cpObj = course.checkpoints.find((c) => c.index === sim.checkpoint)
    const respawnPoint = cpObj ? cpObj.respawn : course.spawn

    const targetX = sim.position.z < steerUntilZ ? aimX + steerOffsetX : aimX
    const dx = targetX - sim.position.x
    const dz = aimZ - sim.position.z
    const dist = Math.hypot(dx, dz) || 1
    const dirX = dx / dist
    const dirZ = dz / dist
    const forward = round3(Math.max(-1, Math.min(1, dirZ)))
    const strafe = round3(Math.max(-1, Math.min(1, -dirX)))

    let jumpPressed = false
    let jumpHeld = false
    if (sim.grounded && tick >= startJumpTick && sim.position.z < cutJumpAtZ) {
      jumpPressed = true
      jumpHeld = true
      jumpRiseTicks = 0
    } else if (
      sim.jumpRising &&
      tick >= jumpHoldFromTick &&
      sim.position.z < cutJumpAtZ &&
      jumpRiseTicks < airJumpHoldMax
    ) {
      jumpHeld = true
      jumpRiseTicks++
    }

    let divePressed = false
    if (
      diveCount < maxDiveCount &&
      tick >= nextDiveAllowedTick &&
      sim.diveCooldown <= 0 &&
      sim.diveTimer <= 0 &&
      sim.stumbleTimer <= 0 &&
      sim.position.z < diveStopAtZ
    ) {
      divePressed = true
      const extra = diveDelaySeq && diveCount < diveDelaySeq.length ? diveDelaySeq[diveCount] : diveGapExtra
      nextDiveAllowedTick = tick + 45 + extra
      diveCount++
    }

    if (record) {
      let flags = 0
      if (jumpHeld) flags |= FLAG_JUMP_HELD
      if (jumpPressed) flags |= FLAG_JUMP_PRESSED
      if (divePressed) flags |= FLAG_DIVE_PRESSED
      actions.push([forward, strafe, flags])
    }

    const input = { forward, strafe, jumpHeld, jumpPressed, divePressed, cameraYaw: 0 }
    const events = stepRunner(sim, input, world, FIXED_STEP_SEC, respawnPoint)

    for (const ev of events) {
      if (ev.kind === "respawn") falls++
      else if (ev.kind === "hit") hits++
      else if (ev.kind === "bounce") bounces++
      else if (ev.kind === "finish") finished = true
    }

    if (finished || falls > 0 || (abortOnHit && hits > 0) || sim.position.z > 154) {
      return { finished, ticks: tick + 1, falls, hits, bounces, dives: diveCount, maxZ: sim.position.z, finalPos: sim.position }
    }
  }

  return { finished: false, ticks: maxTicks, falls, hits, bounces, dives: diveCount, maxZ: sim.position.z, finalPos: sim.position }
}

function searchTas({ startTimeSec }) {
  const t0 = Date.now()
  const maxTicks = 420
  const worlds = buildWorldCache(startTimeSec, maxTicks)
  let best = null
  let evals = 0

  const consider = (params, abortOnHit = true) => {
    evals++
    const res = simPolicy({ worlds, params, maxTicks: best ? Math.min(maxTicks, best.ticks) : maxTicks, record: false, abortOnHit })
    if (res.finished && res.falls === 0 && res.hits === 0) {
      if (!best || res.ticks < best.ticks || (res.ticks === best.ticks && res.bounces < best.bounces)) {
        best = { ticks: res.ticks, bounces: res.bounces, params }
      }
    }
    return res
  }

  // Stage 1: fast grid over initial jump/dive timing, lateral line, and hold duration
  // Note: spawn drops from y=1.1 and lands around tick ~13-14.
  for (let startJumpTick = 0; startJumpTick <= 20; startJumpTick += 4) {
    for (let firstDiveTick = 0; firstDiveTick <= 36; firstDiveTick += 2) {
      for (const airJumpHoldMax of [12, 24, 40]) {
        for (const diveGapExtra of [0, 2, 4]) {
          for (const aimX of [5.5, 7.5, 9.5, 11.0]) {
            consider({
              startJumpTick,
              firstDiveTick,
              diveGapExtra,
              airJumpHoldMax,
              aimX,
              aimZ: 146.5,
            })
          }
        }
      }
    }
  }
  // Stage 1a: if start dive is delayed, check wider firstDiveTick with early-bounce dodge
  if (!best || best.ticks > 280) {
    for (let firstDiveTick = 0; firstDiveTick <= 45; firstDiveTick += 1) {
      for (const diveGapExtra of [0, 1, 2, 3, 5]) {
        for (const aimX of [6.0, 7.0, 8.0, 9.0, 10.5, 11.5]) {
          for (const airJumpHoldMax of [18, 30, 45]) {
            consider({
              startJumpTick: 0,
              firstDiveTick,
              diveGapExtra,
              airJumpHoldMax,
              aimX,
              aimZ: 146.5,
            })
          }
        }
      }
    }
  }

  // Stage 1b: if still not found, widen diveGapExtra & aimX & steerOffsetX
  if (!best) {
    for (let firstDiveTick = 0; firstDiveTick <= 45; firstDiveTick += 3) {
      for (const diveGapExtra of [0, 1, 2, 4, 7, 12]) {
        for (const aimX of [5.5, 7.5, 9.5]) {
          for (const airJumpHoldMax of [6, 16, 30, 50]) {
            for (const startJumpTick of [0, 8, 16]) {
              consider({
                startJumpTick,
                firstDiveTick,
                diveGapExtra,
                airJumpHoldMax,
                aimX,
                aimZ: 146.5,
              })
            }
          }
        }
      }
    }
  }

  // Stage 2: coordinate refinement to shave ticks down to a tight local optimum
  if (best) {
    for (let round = 0; round < 3; round++) {
      const prev = best.ticks
      const p = best.params
      for (const fd of [-3, -2, -1, 0, 1, 2, 3]) {
        for (const sj of [-2, -1, 0, 1, 2]) {
          consider({
            ...p,
            startJumpTick: Math.max(0, p.startJumpTick + sj),
            firstDiveTick: Math.max(0, p.firstDiveTick + fd),
          })
        }
      }
      for (const aj of [0, 2, 5, 8, 12, 16, 20, 26, 34, 44, 60]) {
        consider({ ...best.params, airJumpHoldMax: aj })
      }
      for (const ax of [3.5, 4.5, 5.5, 6.5, 7.0, 7.5, 8.0, 8.5, 9.5, 10.5, 11.5]) {
        consider({ ...best.params, aimX: ax })
      }
      for (const dg of [0, 1, 2, 3, 4, 5, 6, 8, 10]) {
        consider({ ...best.params, diveGapExtra: dg })
      }
      for (const ds of [100, 110, 120, 125, 130, 135, 140, 999]) {
        consider({ ...best.params, diveStopAtZ: ds })
      }
      // Per-dive delay coordinate descent (first 6 dives)
      for (let d = 0; d < 6; d++) {
        const curSeq = best.params.diveDelaySeq
          ? [...best.params.diveDelaySeq]
          : new Array(6).fill(best.params.diveGapExtra)
        for (const delta of [0, 1, 2, 3, 4, 6, 8, 12]) {
          const nextSeq = [...curSeq]
          nextSeq[d] = delta
          consider({ ...best.params, diveDelaySeq: nextSeq })
        }
      }
      // Early jump cut
      for (const cz of [120, 125, 130, 135, 138, 140, 999]) {
        consider({ ...best.params, cutJumpAtZ: cz })
      }
      if (best.ticks >= prev) break
    }
  }

  if (!best) {
    throw new Error(`No 0-fall/0-hit TAS clear found for startTimeSec=${startTimeSec} after ${evals} evals`)
  }

  // Record exact actions with fresh unmodified world snapshots
  const freshWorlds = buildWorldCache(startTimeSec, best.ticks + 10)
  const sim = createRunner(course.spawn, course.spawnYaw)
  const actions = []
  const {
    startJumpTick = 4,
    firstDiveTick = 4,
    diveGapExtra = 0,
    diveDelaySeq = null,
    aimX = 7.5,
    aimZ = 146.5,
    airJumpHoldMax = 40,
    jumpHoldFromTick = 0,
    cutJumpAtZ = 999,
    diveStopAtZ = 999,
    maxDiveCount = 20,
    steerOffsetX = 0,
    steerUntilZ = 0,
  } = best.params
  let diveCount = 0
  let jumpRiseTicks = 0
  let nextDiveAllowedTick = firstDiveTick
  for (let tick = 0; tick < best.ticks + 5; tick++) {
    const world = freshWorlds[tick]
    const cpObj = course.checkpoints.find((c) => c.index === sim.checkpoint)
    const respawnPoint = cpObj ? cpObj.respawn : course.spawn
    const targetX = sim.position.z < steerUntilZ ? aimX + steerOffsetX : aimX
    const dx = targetX - sim.position.x
    const dz = aimZ - sim.position.z
    const dist = Math.hypot(dx, dz) || 1
    const forward = round3(Math.max(-1, Math.min(1, dz / dist)))
    const strafe = round3(Math.max(-1, Math.min(1, -dx / dist)))
    let jumpPressed = false
    let jumpHeld = false
    if (sim.grounded && tick >= startJumpTick && sim.position.z < cutJumpAtZ) {
      jumpPressed = true
      jumpHeld = true
      jumpRiseTicks = 0
    } else if (sim.jumpRising && tick >= jumpHoldFromTick && sim.position.z < cutJumpAtZ && jumpRiseTicks < airJumpHoldMax) {
      jumpHeld = true
      jumpRiseTicks++
    }
    let divePressed = false
    if (
      diveCount < maxDiveCount &&
      tick >= nextDiveAllowedTick &&
      sim.diveCooldown <= 0 &&
      sim.diveTimer <= 0 &&
      sim.stumbleTimer <= 0 &&
      sim.position.z < diveStopAtZ
    ) {
      divePressed = true
      const extra = diveDelaySeq && diveCount < diveDelaySeq.length ? diveDelaySeq[diveCount] : diveGapExtra
      nextDiveAllowedTick = tick + 45 + extra
      diveCount++
    }
    let flags = 0
    if (jumpHeld) flags |= FLAG_JUMP_HELD
    if (jumpPressed) flags |= FLAG_JUMP_PRESSED
    if (divePressed) flags |= FLAG_DIVE_PRESSED
    actions.push([forward, strafe, flags])
    const events = stepRunner(sim, { forward, strafe, jumpHeld, jumpPressed, divePressed, cameraYaw: 0 }, world, FIXED_STEP_SEC, respawnPoint)
    if (events.some((e) => e.kind === "finish")) break
  }

  return {
    actions,
    params: best.params,
    searchMs: Date.now() - t0,
    evals,
  }
}

function buildReplayDoc({ levelId, seed, startTimeSec, agentId, actions, notes, extra = {} }) {
  const r1 = replayActions({ levelId, startTimeSec, actions })
  const r2 = replayActions({ levelId, startTimeSec, actions })
  if (r1.determinism_hash !== r2.determinism_hash) {
    throw new Error(`Double-run determinism mismatch for ${agentId} seed=${seed}!`)
  }
  if (r1.actions_sha256 !== r2.actions_sha256) {
    throw new Error(`Double-run actions SHA mismatch for ${agentId} seed=${seed}!`)
  }
  const trimmedActions = actions.slice(0, r1.ticks)
  const doc = {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: levelId,
    rng_seed: seed,
    tick_rate_hz: TICK_RATE_HZ,
    actions: trimmedActions,
    final_score: r1.ticks,
    frames_or_moves: r1.ticks,
    metric_label: "clear_ticks",
    higher_is_better: false,
    determinism_hash: r1.determinism_hash,
    agent_id: agentId,
    verified_at: verifiedAt,
    verified_double_run: true,
    notes,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      start_time_sec: startTimeSec,
      finished: r1.finished,
      time_sec: r1.time_sec,
      falls: r1.falls,
      deaths: r1.deaths,
      hits: r1.hits,
      bounces: r1.bounces,
      dives: r1.dives,
      jumps: r1.jumps,
      max_speed_mps: r1.max_speed_mps,
      max_checkpoint: r1.max_checkpoint,
      max_z: r1.max_z,
      final_position: r1.final_position,
      actions_sha256: r1.actions_sha256,
      ...extra,
    },
  }
  return { doc, stats: r1 }
}

const summary = {
  game_id: GAME_ID,
  upstream_repo: UPSTREAM_REPO,
  commit_sha: COMMIT_SHA,
  level_id: course.id,
  tick_rate_hz: TICK_RATE_HZ,
  results: [],
}

for (const sc of SCENARIOS) {
  console.log(`\n=== Scenario ${sc.tag} (seed=${sc.seed}, startTimeSec=${sc.startTimeSec}) ===`)
  const baseRun = runBaselineNpc({ seed: sc.seed, startTimeSec: sc.startTimeSec })
  const baseFile = `${GAME_ID}_baseline_npc_${sc.tag}.json`
  const baseBuilt = buildReplayDoc({
    levelId: course.id,
    seed: sc.seed,
    startTimeSec: sc.startTimeSec,
    agentId: "baseline_upstream_npc",
    actions: baseRun.actions,
    notes: `Upstream npcInput baseline racer (${baseRun.npcName}, skill=${baseRun.npcSkill}) on ${course.id} (startTimeSec=${sc.startTimeSec}).`,
    extra: { npc_name: baseRun.npcName, npc_skill: baseRun.npcSkill },
  })
  writeFileSync(join(runsDir, baseFile), JSON.stringify(baseBuilt.doc))
  console.log(
    `  BASE: finished=${baseBuilt.stats.finished} ticks=${baseBuilt.stats.ticks} (${baseBuilt.stats.time_sec}s) falls=${baseBuilt.stats.falls} hits=${baseBuilt.stats.hits} bounces=${baseBuilt.stats.bounces} maxSpd=${baseBuilt.stats.max_speed_mps}m/s det=${baseBuilt.stats.determinism_hash.slice(0, 18)}...`,
  )

  const tasRun = searchTas({ startTimeSec: sc.startTimeSec })
  const tasFile = `${GAME_ID}_tas_dive_chain_${sc.tag}.json`
  const tasBuilt = buildReplayDoc({
    levelId: course.id,
    seed: sc.seed,
    startTimeSec: sc.startTimeSec,
    agentId: "tas_dive_chain_search",
    actions: tasRun.actions,
    notes: `TAS jump+dive momentum-stacking search (0-fall, 0-death, 0-hit) on ${course.id} (startTimeSec=${sc.startTimeSec}).`,
    extra: {
      search: {
        policy: "jump_dive_stack_grid_coord_descent",
        search_ms: tasRun.searchMs,
        evals: tasRun.evals,
        params: tasRun.params,
      },
    },
  })
  writeFileSync(join(runsDir, tasFile), JSON.stringify(tasBuilt.doc))
  console.log(
    `  TAS : finished=${tasBuilt.stats.finished} ticks=${tasBuilt.stats.ticks} (${tasBuilt.stats.time_sec}s) falls=${tasBuilt.stats.falls} hits=${tasBuilt.stats.hits} bounces=${tasBuilt.stats.bounces} dives=${tasBuilt.stats.dives} jumps=${tasBuilt.stats.jumps} maxSpd=${tasBuilt.stats.max_speed_mps}m/s evals=${tasRun.evals} (${tasRun.searchMs}ms) det=${tasBuilt.stats.determinism_hash.slice(0, 18)}...`,
  )

  summary.results.push({
    seed: sc.seed,
    start_time_sec: sc.startTimeSec,
    baseline: {
      file: baseFile,
      ...baseBuilt.stats,
      npc_name: baseRun.npcName,
      npc_skill: baseRun.npcSkill,
    },
    tas: {
      file: tasFile,
      ...tasBuilt.stats,
      search_ms: tasRun.searchMs,
      evals: tasRun.evals,
    },
    delta_ticks: baseBuilt.stats.ticks - tasBuilt.stats.ticks,
    delta_sec: round3(baseBuilt.stats.time_sec - tasBuilt.stats.time_sec),
    speedup: round3(baseBuilt.stats.ticks / tasBuilt.stats.ticks),
  })
}

writeFileSync(join(here, "summary.json"), JSON.stringify(summary, null, 2))
console.log(`\nWrote summary.json`)
