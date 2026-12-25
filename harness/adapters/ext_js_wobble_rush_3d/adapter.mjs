import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import {
  FIXED_STEP_SEC,
  SUNRISE_SCRAMBLE,
  createRunner,
  createWorldSnapshot,
  stepRunner,
} from "./core/wobble_rush_3d.mjs"

export const GAME_ID = "ext_js_wobble_rush_3d"
export const UPSTREAM_REPO = "code-yeongyu/wobble-rush-3d"
export const COMMIT_SHA = "b395e4a91ebd"
export const TICK_RATE_HZ = 60

export const FLAG_JUMP_HELD = 1
export const FLAG_JUMP_PRESSED = 2
export const FLAG_DIVE_PRESSED = 4

export const COURSES_BY_ID = {
  [SUNRISE_SCRAMBLE.id]: SUNRISE_SCRAMBLE,
}

export function round3(v) {
  return Math.round(v * 1000) / 1000
}

export function encodeAction(input) {
  let flags = 0
  if (input.jumpHeld) flags |= FLAG_JUMP_HELD
  if (input.jumpPressed) flags |= FLAG_JUMP_PRESSED
  if (input.divePressed) flags |= FLAG_DIVE_PRESSED
  return [round3(input.forward), round3(input.strafe), flags]
}

export function decodeAction(action) {
  if (!Array.isArray(action) || action.length !== 3) {
    throw new Error(`Invalid action tuple: ${JSON.stringify(action)}`)
  }
  const [forward, strafe, flags] = action
  return {
    forward: Number(forward),
    strafe: Number(strafe),
    jumpHeld: (flags & FLAG_JUMP_HELD) !== 0,
    jumpPressed: (flags & FLAG_JUMP_PRESSED) !== 0,
    divePressed: (flags & FLAG_DIVE_PRESSED) !== 0,
    cameraYaw: 0,
  }
}

export function sha256Hex(str) {
  return `sha256:${createHash("sha256").update(str).digest("hex")}`
}

export function computeActionsSha256(actions) {
  return sha256Hex(JSON.stringify(actions))
}

export function getCourse(levelId) {
  const course = COURSES_BY_ID[levelId]
  if (!course) {
    throw new Error(`Unknown level_id: ${levelId}`)
  }
  return course
}

export function replayActions({ levelId = "sunrise-scramble", startTimeSec = 0, actions, maxTicks = 10000 }) {
  const course = getCourse(levelId)
  const sim = createRunner(course.spawn, course.spawnYaw)
  const hash = createHash("sha256")

  let finished = false
  let finishTick = null
  let falls = 0
  let hits = 0
  let bounces = 0
  let dives = 0
  let jumps = 0
  let maxSpeed = 0
  let maxCheckpoint = -1
  let maxZ = sim.position.z

  const n = Math.min(actions.length, maxTicks)
  for (let tick = 0; tick < n; tick++) {
    const timeSec = startTimeSec + tick * FIXED_STEP_SEC
    const world = createWorldSnapshot(course, timeSec)
    const cpObj = course.checkpoints.find((c) => c.index === sim.checkpoint)
    const respawnPoint = cpObj ? cpObj.respawn : course.spawn
    const input = decodeAction(actions[tick])
    const events = stepRunner(sim, input, world, FIXED_STEP_SEC, respawnPoint)

    const spd = Math.hypot(sim.velocity.x, sim.velocity.z)
    if (spd > maxSpeed) maxSpeed = spd
    if (sim.checkpoint > maxCheckpoint) maxCheckpoint = sim.checkpoint
    if (sim.position.z > maxZ) maxZ = sim.position.z

    let eventMask = ""
    for (const ev of events) {
      if (ev.kind === "respawn") falls++
      else if (ev.kind === "hit") hits++
      else if (ev.kind === "bounce") bounces++
      else if (ev.kind === "dive") dives++
      else if (ev.kind === "jump") jumps++
      else if (ev.kind === "finish" && !finished) {
        finished = true
        finishTick = tick + 1
      }
      eventMask += ev.kind[0]
    }

    hash.update(
      `${tick}|${sim.position.x.toFixed(6)},${sim.position.y.toFixed(6)},${sim.position.z.toFixed(6)}|` +
        `${sim.velocity.x.toFixed(6)},${sim.velocity.y.toFixed(6)},${sim.velocity.z.toFixed(6)}|` +
        `${sim.grounded ? 1 : 0}|${sim.checkpoint}|${sim.state}|${eventMask}\n`,
    )

    if (finished) break
  }

  const ticksExecuted = finishTick !== null ? finishTick : n
  const determinismHash = `sha256:${hash.digest("hex")}`
  const actionsSha256 = computeActionsSha256(actions.slice(0, ticksExecuted))

  return {
    finished,
    ticks: ticksExecuted,
    time_sec: round3(ticksExecuted * FIXED_STEP_SEC),
    falls,
    deaths: falls,
    hits,
    bounces,
    dives,
    jumps,
    max_speed_mps: round3(maxSpeed),
    max_checkpoint: maxCheckpoint,
    max_z: round3(maxZ),
    final_position: {
      x: round3(sim.position.x),
      y: round3(sim.position.y),
      z: round3(sim.position.z),
    },
    determinism_hash: determinismHash,
    actions_sha256: actionsSha256,
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2)
  if (args[0] === "--verify" && args[1]) {
    const doc = JSON.parse(readFileSync(args[1], "utf8"))
    const startTimeSec = doc.extra?.start_time_sec ?? 0
    const r1 = replayActions({ levelId: doc.level_id, startTimeSec, actions: doc.actions })
    const r2 = replayActions({ levelId: doc.level_id, startTimeSec, actions: doc.actions })
    const detMatch = r1.determinism_hash === r2.determinism_hash && r1.determinism_hash === doc.determinism_hash
    const actMatch = r1.actions_sha256 === r2.actions_sha256 && (doc.extra?.actions_sha256 ? r1.actions_sha256 === doc.extra.actions_sha256 : true)
    console.log(JSON.stringify({ file: args[1], detMatch, actMatch, ...r1 }, null, 2))
    if (!detMatch || !actMatch) process.exit(1)
  } else {
    console.error("Usage: node adapter.mjs --verify <replay.json>")
    process.exit(1)
  }
}
