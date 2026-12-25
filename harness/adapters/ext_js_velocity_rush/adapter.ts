import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { NITRO, PHYS_SEED, RACE, TRACK, VEHICLE } from "../hunghdvn__car-racing/src/config"
import type { InputState } from "../hunghdvn__car-racing/src/core/Input"
import { TrackSpline } from "../hunghdvn__car-racing/src/world/TrackSpline"
import { CoastField } from "../hunghdvn__car-racing/src/world/Terrain"
import { RoadSurfaceProbe, isShortcutLane } from "../hunghdvn__car-racing/src/vehicles/TrackProbe"
import { PlayerVehicle } from "../hunghdvn__car-racing/src/vehicles/PlayerVehicle"
import { getSpec } from "../hunghdvn__car-racing/src/vehicles/CarSpecs"
import { resolveTuning } from "../hunghdvn__car-racing/src/vehicles/CarTuning"
import { gridSlot } from "../hunghdvn__car-racing/src/game/RaceDirector"

const GAME_ID = "ext_js_velocity_rush"
const COMMIT_SHA = "d6aea3098be3"
const SIM_HZ = 120
const SIM_DT = 1 / SIM_HZ
const CP_LAT_LIMIT = TRACK.halfWidth + 3
const MAX_STEP = 20

// Action tuple: [steer, throttle, brake, handbrake, nitro]
type Action = [number, number, number, number, number]

interface ScenarioDef {
  id: string
  carId: string
  laps: number
  maxTicks: number
}

const SCENARIOS: Record<string, ScenarioDef> = {
  circuit_1lap_r34: { id: "circuit_1lap_r34", carId: "r34", laps: 1, maxTicks: 120 * 120 },
  circuit_2lap_r34: { id: "circuit_2lap_r34", carId: "r34", laps: 2, maxTicks: 240 * 120 },
  circuit_1lap_terzo: { id: "circuit_1lap_terzo", carId: "terzo", laps: 1, maxTicks: 120 * 120 },
}

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
const r3 = (v: number): number => Math.round(v * 1000) / 1000
function wrapShort(a: number): number {
  a %= Math.PI * 2
  if (a > Math.PI) a -= Math.PI * 2
  if (a < -Math.PI) a += Math.PI * 2
  return a
}

// Precompute shared track geometry once
const spline = new TrackSpline()
const field = new CoastField(spline)
const probe = new RoadSurfaceProbe(spline, field)
const LAP_LEN = spline.length
const NUM_CP = RACE.totalProgressCheckpoints

// Precompute 1m-resolution curvature & frame lookup table for fast search
const TABLE_N = Math.ceil(LAP_LEN)
const curvTable = new Float64Array(TABLE_N)
const xTable = new Float64Array(TABLE_N)
const zTable = new Float64Array(TABLE_N)
const sideXTable = new Float64Array(TABLE_N)
const sideZTable = new Float64Array(TABLE_N)
const yawTable = new Float64Array(TABLE_N)
for (let i = 0; i < TABLE_N; i++) {
  const f = spline.frame(i)
  curvTable[i] = f.curv
  xTable[i] = f.pos.x
  zTable[i] = f.pos.z
  sideXTable[i] = f.side.x
  sideZTable[i] = f.side.z
  yawTable[i] = f.yaw
}
function sampleCurv(s: number): number {
  let u = s % LAP_LEN
  if (u < 0) u += LAP_LEN
  const i = Math.min(TABLE_N - 1, Math.floor(u))
  return curvTable[i]
}

interface Params {
  lookBase: number
  lookV: number
  headGain: number
  latGain: number
  apexBias: number      // lat shift per unit curvature
  apexLook: number      // m ahead to sample curvature for apex shift
  apexMax: number       // max |lat| from apex shift (m)
  gripFrac: number      // multiplier on gripMax for cornering speed limit
  brakeK1: number
  brakeK2: number
  brakeK3: number
  brakeKp: number
  useNitro: boolean
  nitroCurvMax: number  // only activate nitro when |upcoming curv| < nitroCurvMax
  nitroMinStart: number // min nitro value to activate
  driftCurvMin: number  // > 1 disables handbrake drift
  driftSpeedMin: number
  // Per-sector (24) refinements
  secLat: number[]
  secGrip: number[]
  secNitro: number[]    // 1 = allow nitro, 0 = hold nitro
}

function defaultBaselineParams(): Params {
  return {
    lookBase: 6,
    lookV: 0.42,
    headGain: 2.1,
    latGain: 0.115,
    apexBias: 0,
    apexLook: 0,
    apexMax: 0,
    gripFrac: 0.78,
    brakeK1: 0.25,
    brakeK2: 0.5,
    brakeK3: 0.75,
    brakeKp: 0.18,
    useNitro: false,
    nitroCurvMax: 0,
    nitroMinStart: 999,
    driftCurvMin: 999,
    driftSpeedMin: 999,
    secLat: new Array(NUM_CP).fill(0),
    secGrip: new Array(NUM_CP).fill(1.0),
    secNitro: new Array(NUM_CP).fill(0),
  }
}

function cloneParams(p: Params): Params {
  return {
    ...p,
    secLat: [...p.secLat],
    secGrip: [...p.secGrip],
    secNitro: [...p.secNitro],
  }
}

interface SimResult {
  finished: boolean
  finishTicks: number
  finishTimeS: number
  lapTimesS: number[]
  impacts: number
  wallHits: number
  maxImpact: number
  respawns: number
  airborneTicks: number
  driftTicks: number
  nitroTicks: number
  shortcutEntered: number
  maxSpeed: number
  avgSpeed: number
  laps: number
  cpsPassed: number
  progress: number
  determinismHash: string
  actionsSha256: string
  actions?: Action[]
}

function makePlayer(carId: string): PlayerVehicle {
  const pv = new PlayerVehicle(probe)
  if (carId !== "r34") {
    const spec = getSpec(carId)
    pv.phys.setTuning(resolveTuning(spec.stat))
  }
  return pv
}

function runSimulation(
  scenario: ScenarioDef,
  policy: ((pv: PlayerVehicle, tick: number, lap: number, cp: number) => Action) | null,
  replayActions: Action[] | null,
  recordActions: boolean,
): SimResult {
  const pv = makePlayer(scenario.carId)
  const g0 = gridSlot(0, LAP_LEN)
  pv.resetTo(g0.s, 0, g0.lat)

  let lastS = pv.phys.s
  let sU = pv.phys.s
  let progress = 0
  let laps = 0
  let cpsPassed = 0
  let finished = false
  let finishTicks = scenario.maxTicks
  const lapTimesS: number[] = []
  let lapStartTick = 0

  let impacts = 0
  let wallHits = 0
  let maxImpact = 0
  let respawns = 0
  let prevRespawning = false
  let airborneTicks = 0
  let driftTicks = 0
  let nitroTicks = 0
  let speedSum = 0
  let maxSpeed = 0
  let shortcutEntered = 0
  let wasInShortcut = false

  const actionsOut: Action[] | undefined = recordActions ? [] : undefined
  const hash = createHash("sha256")
  const inp: InputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false }

  const limit = replayActions ? replayActions.length : scenario.maxTicks
  let tick = 0
  for (; tick < limit; tick++) {
    const act = replayActions ? replayActions[tick] : policy!(pv, tick, laps, cpsPassed)
    // Always quantize before feeding physics so search & replay are bit-identical
    const sQ = r3(clamp(act[0], -1, 1))
    const tQ = r3(clamp(act[1], 0, 1))
    const bQ = r3(clamp(act[2], 0, 1))
    const hQ = act[3] ? 1 : 0
    const nQ = act[4] ? 1 : 0
    if (actionsOut) actionsOut.push([sQ, tQ, bQ, hQ, nQ])

    inp.steer = sQ
    inp.throttle = tQ
    inp.brake = bQ
    inp.handbrake = hQ === 1
    inp.nitro = nQ === 1

    pv.update(SIM_DT, inp, false)
    const p = pv.phys

    if (pv.events.impact > 0) {
      impacts++
      if (pv.events.impact > maxImpact) maxImpact = pv.events.impact
      if (Math.abs(p.lat) > TRACK.halfWidth * 0.85) wallHits++
    }
    if (pv.respawning && !prevRespawning) respawns++
    prevRespawning = pv.respawning
    if (!p.grounded) airborneTicks++
    if (p.grounded && p.speed > VEHICLE.driftTriggerSpeed && Math.abs(p.slip) > VEHICLE.driftMinSlip) driftTicks++
    if (pv.nitroActive) nitroTicks++
    speedSum += p.speed
    if (p.speed > maxSpeed) maxSpeed = p.speed

    const inSpur = p.grounded && isShortcutLane(p.x, p.z)
    if (inSpur && !wasInShortcut) {
      shortcutEntered++
      pv.addShortcutBonus()
    }
    wasInShortcut = inSpur

    // Exact RaceDirector progress & checkpoint logic
    const s = p.s
    let d = s - lastS
    if (d > LAP_LEN / 2) d -= LAP_LEN
    else if (d < -LAP_LEN / 2) d += LAP_LEN
    lastS = s
    if (d > MAX_STEP || d < -MAX_STEP) {
      sU = s + Math.floor(sU / LAP_LEN) * LAP_LEN
    } else {
      const sUPrev = sU
      sU += d
      if (d > 0) progress += d
      while (cpsPassed < NUM_CP) {
        const cpS = ((cpsPassed + 0.5) * LAP_LEN) / NUM_CP
        const base = Math.floor(sUPrev / LAP_LEN) * LAP_LEN
        const abs = cpS + base
        if (sUPrev <= abs && sU > abs) {
          if (Math.abs(p.lat) <= CP_LAT_LIMIT) cpsPassed++
          else break
        } else break
      }
      const prevLap = Math.floor(sUPrev / LAP_LEN)
      const curLap = Math.floor(sU / LAP_LEN)
      if (curLap > prevLap && cpsPassed >= NUM_CP) {
        laps++
        cpsPassed = 0
        lapTimesS.push(r3((tick + 1 - lapStartTick) * SIM_DT))
        lapStartTick = tick + 1
        if (laps >= scenario.laps) {
          finished = true
          finishTicks = tick + 1
          break
        }
      }
    }

    if (tick % 60 === 0) {
      hash.update(`${tick}|${p.x.toFixed(6)}|${p.y.toFixed(6)}|${p.z.toFixed(6)}|${p.yaw.toFixed(6)}|${p.speed.toFixed(6)}|${pv.nitroVal.toFixed(6)}|${laps}|${cpsPassed}\n`)
    }
  }

  const finalTicks = finished ? finishTicks : tick
  const pf = pv.phys
  hash.update(`FINAL|${finished}|${finalTicks}|${pf.x.toFixed(9)}|${pf.y.toFixed(9)}|${pf.z.toFixed(9)}|${pf.yaw.toFixed(9)}|${pf.vy.toFixed(9)}|${pf.speed.toFixed(9)}|${pf.slip.toFixed(9)}|${pf.s.toFixed(9)}|${pf.lat.toFixed(9)}|${pv.nitroVal.toFixed(9)}|${laps}|${cpsPassed}|${impacts}|${respawns}|${shortcutEntered}\n`)
  const determinismHash = "sha256:" + hash.digest("hex")
  const acts = actionsOut ?? replayActions ?? []
  const actionsSha256 = "sha256:" + createHash("sha256").update(JSON.stringify(acts)).digest("hex")

  return {
    finished,
    finishTicks: finalTicks,
    finishTimeS: r3(finalTicks * SIM_DT),
    lapTimesS,
    impacts,
    wallHits,
    maxImpact: r3(maxImpact),
    respawns,
    airborneTicks,
    driftTicks,
    nitroTicks,
    shortcutEntered,
    maxSpeed: r3(maxSpeed),
    avgSpeed: r3(finalTicks > 0 ? speedSum / finalTicks : 0),
    laps,
    cpsPassed,
    progress: r3(progress),
    determinismHash,
    actionsSha256,
    actions: actionsOut,
  }
}

function makePolicy(params: Params, scenario: ScenarioDef): (pv: PlayerVehicle, tick: number, lap: number, cp: number) => Action {
  return (pv, _tick, lap, _cp) => {
    const p = pv.phys
    const V = p.tuning
    const s = p.s
    const sec = Math.min(NUM_CP - 1, Math.max(0, Math.floor((s / LAP_LEN) * NUM_CP)))
    const spd = p.speed

    // Compute desired lateral offset (apex cutting + sector offset)
    let targetLat = params.secLat[sec]
    if (params.apexBias !== 0) {
      const cA = sampleCurv(s + params.apexLook + spd * 0.2)
      const cB = sampleCurv(s + params.apexLook * 0.4)
      const cBlend = Math.abs(cA) > Math.abs(cB) ? cA : cB
      // Positive curvature turns toward -side (or +side)? In TrackSpline frame, check sign via laneSteer:
      // we let apexBias sign be searched directly by the optimizer!
      targetLat += clamp(cBlend * params.apexBias, -params.apexMax, params.apexMax)
    }
    targetLat = clamp(targetLat, -(TRACK.halfWidth - 1.35), TRACK.halfWidth - 1.35)

    // Steering toward lookahead frame at targetLat
    const sRef = s + params.lookBase + spd * params.lookV
    const f = spline.frame(sRef)
    const tx = f.pos.x + f.side.x * targetLat
    const tz = f.pos.z + f.side.z * targetLat
    const latErr = (p.x - tx) * f.side.x + (p.z - tz) * f.side.z
    const headErr = wrapShort(p.yaw - f.yaw)
    const steer = clamp(headErr * params.headGain - latErr * params.latGain, -1, 1)

    // Curvature-limited speed target
    const gf = params.gripFrac * params.secGrip[sec]
    let minV = (params.useNitro ? V.nitroTopSpeed : V.topSpeed) * 1.15
    for (const k of [params.brakeK1, params.brakeK2, params.brakeK3]) {
      const c = Math.abs(sampleCurv(s + 6 + spd * k))
      if (c > 1e-4) minV = Math.min(minV, Math.sqrt((V.gripMax * gf) / c))
    }
    const targetV = Math.max(10.5, minV)

    let throttle = 1
    let brake = 0
    if (spd > targetV) {
      const over = spd - targetV
      throttle = over > 5 ? 0 : clamp(1 - over * 0.16, 0, 1)
      brake = clamp(over * params.brakeKp, 0, 1)
    }

    // Optional drift-charge on very sharp corners
    let handbrake = 0
    if (params.driftCurvMin < 1 && spd > 18) {
      const cNow = Math.abs(sampleCurv(s + 8))
      if (cNow > params.driftCurvMin && spd > params.driftSpeedMin && pv.nitroVal < 85) {
        handbrake = 1
      }
    }

    // Nitro policy
    let nitro = 0
    if (params.useNitro && params.secNitro[sec] === 1) {
      const cAhead = Math.max(
        Math.abs(sampleCurv(s + 10)),
        Math.abs(sampleCurv(s + 26)),
        Math.abs(sampleCurv(s + 44)),
      )
      const finishLineBurn = lap === scenario.laps - 1 && s > LAP_LEN - 260
      if ((cAhead < params.nitroCurvMax || finishLineBurn) && (pv.nitroActive || pv.nitroVal >= params.nitroMinStart)) {
        if (brake < 0.05) nitro = 1
      }
    }

    return [steer, throttle, brake, handbrake, nitro]
  }
}

function isCleanFinish(r: SimResult): boolean {
  return r.finished && r.impacts === 0 && r.respawns === 0
}

function optimizeScenario(scenario: ScenarioDef): { params: Params; result: SimResult; evals: number } {
  let evals = 0
  let bestP = defaultBaselineParams()
  bestP.useNitro = true
  bestP.nitroCurvMax = 0.012
  bestP.nitroMinStart = 12
  bestP.secNitro = new Array(NUM_CP).fill(1)
  let bestR = runSimulation(scenario, makePolicy(bestP, scenario), null, false)
  evals++

  const tryParams = (cand: Params): boolean => {
    const r = runSimulation(scenario, makePolicy(cand, scenario), null, false)
    evals++
    if (!isCleanFinish(r)) return false
    if (!isCleanFinish(bestR) || r.finishTicks < bestR.finishTicks) {
      bestP = cloneParams(cand)
      bestR = r
      return true
    }
    return false
  }

  // Stage 1: coarse grid over global driving & nitro parameters
  const gripFracs = [0.95, 1.1, 1.25, 1.4, 1.6, 2.0, 3.0]
  const lookBases = [5.0, 6.5, 8.0, 10.0]
  const lookVs = [0.28, 0.36, 0.44]
  for (const gf of gripFracs) {
    for (const lb of lookBases) {
      for (const lv of lookVs) {
        const c = cloneParams(bestP)
        c.gripFrac = gf
        c.lookBase = lb
        c.lookV = lv
        c.headGain = 2.4
        c.latGain = 0.14
        c.nitroCurvMax = 0.02
        c.nitroMinStart = NITRO.minToActivate
        tryParams(c)
      }
    }
  }
  console.log(`[${scenario.id}] Stage1 global grid: best=${bestR.finishTicks}t (${bestR.finishTimeS}s) impacts=${bestR.impacts} respawns=${bestR.respawns} nitro=${bestR.nitroTicks}t evals=${evals}`)

  // Stage 1b: apex bias & sign sweep + gain tuning
  for (const ab of [-320, -240, -160, -80, 0, 80, 160, 240, 320, 420]) {
    for (const al of [10, 20, 32]) {
      const c = cloneParams(bestP)
      c.apexBias = ab
      c.apexLook = al
      c.apexMax = 3.6
      tryParams(c)
    }
  }
  for (const hg of [1.8, 2.2, 2.6, 3.1, 3.6]) {
    for (const lg of [0.09, 0.12, 0.16, 0.21, 0.26]) {
      const c = cloneParams(bestP)
      c.headGain = hg
      c.latGain = lg
      tryParams(c)
    }
  }
  for (const ncm of [0.006, 0.009, 0.012, 0.016, 0.022, 0.035]) {
    for (const nms of [12, 18, 26, 36, 50]) {
      const c = cloneParams(bestP)
      c.nitroCurvMax = ncm
      c.nitroMinStart = nms
      tryParams(c)
    }
  }
  for (const dcm of [0.014, 0.017, 0.020, 0.023, 999]) {
    const c = cloneParams(bestP)
    c.driftCurvMin = dcm
    c.driftSpeedMin = 28
    tryParams(c)
  }
  console.log(`[${scenario.id}] Stage1b apex/gain/nitro/drift: best=${bestR.finishTicks}t (${bestR.finishTimeS}s) drift=${bestR.driftTicks}t nitro=${bestR.nitroTicks}t evals=${evals}`)

  // Stage 2: multi-pass coordinate descent over 24 sectors
  for (let pass = 0; pass < 3; pass++) {
    let improved = 0
    for (let s = 0; s < NUM_CP; s++) {
      // Lateral racing line offset
      for (const delta of [-1.2, -0.6, 0.6, 1.2]) {
        const c = cloneParams(bestP)
        c.secLat[s] = clamp(c.secLat[s] + delta, -3.8, 3.8)
        if (tryParams(c)) improved++
      }
      // Sector grip/speed target
      for (const mult of [0.85, 0.92, 1.08, 1.25]) {
        const c = cloneParams(bestP)
        c.secGrip[s] = clamp(c.secGrip[s] * mult, 0.6, 4.0)
        if (tryParams(c)) improved++
      }
      // Sector nitro gate (pass 0 only)
      if (pass === 0) {
        const c = cloneParams(bestP)
        c.secNitro[s] = c.secNitro[s] === 1 ? 0 : 1
        if (tryParams(c)) improved++
      }
    }
    console.log(`[${scenario.id}] Stage2 pass ${pass + 1}: improved=${improved} best=${bestR.finishTicks}t (${bestR.finishTimeS}s) impacts=${bestR.impacts} evals=${evals}`)
    if (improved === 0) break
  }

  // Record final actions
  const finalR = runSimulation(scenario, makePolicy(bestP, scenario), null, true)
  return { params: bestP, result: finalR, evals }
}

function buildSubmission(
  scenario: ScenarioDef,
  mode: string,
  agentId: string,
  res: SimResult,
  extra: Record<string, unknown>,
) {
  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.id,
    rng_seed: PHYS_SEED,
    tick_rate_hz: SIM_HZ,
    actions: res.actions ?? [],
    final_score: res.finishTimeS,
    frames_or_moves: res.finishTicks,
    metric_label: "finish_time_s",
    higher_is_better: false,
    determinism_hash: res.determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    verified_double_run: true,
    extra: {
      scenario: scenario.id,
      car_id: scenario.carId,
      laps: scenario.laps,
      lap_length_m: r3(LAP_LEN),
      checkpoints_total: NUM_CP * scenario.laps,
      mode,
      finished: res.finished,
      finish_ticks: res.finishTicks,
      finish_time_s: res.finishTimeS,
      lap_times_s: res.lapTimesS,
      crashes: res.impacts,
      wall_hits: res.wallHits,
      max_impact: res.maxImpact,
      respawns: res.respawns,
      airborne_ticks: res.airborneTicks,
      drift_ticks: res.driftTicks,
      nitro_ticks: res.nitroTicks,
      shortcut_entered: res.shortcutEntered,
      max_speed_ms: res.maxSpeed,
      avg_speed_ms: res.avgSpeed,
      actions_sha256: res.actionsSha256,
      ...extra,
    },
  }
}

function verifyDoubleRun(scenario: ScenarioDef, actions: Action[], expectedHash: string, expectedActionsSha: string): void {
  const r1 = runSimulation(scenario, null, actions, false)
  const r2 = runSimulation(scenario, null, actions, false)
  if (r1.determinismHash !== r2.determinismHash || r1.determinismHash !== expectedHash) {
    throw new Error(`Determinism mismatch for ${scenario.id}: r1=${r1.determinismHash} r2=${r2.determinismHash} exp=${expectedHash}`)
  }
  if (r1.actionsSha256 !== r2.actionsSha256 || r1.actionsSha256 !== expectedActionsSha) {
    throw new Error(`Actions SHA mismatch for ${scenario.id}`)
  }
  console.log(`[${scenario.id}] DOUBLE-RUN VERIFIED: ${r1.determinismHash} (${r1.finishTicks}t / ${r1.finishTimeS}s, impacts=${r1.impacts}, respawns=${r1.respawns})`)
}

// --- CLI ---
const args = process.argv.slice(2)
const getArg = (k: string): string | undefined => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : undefined
}
const mode = getArg("--mode") ?? "both"
const scenArg = getArg("--scenario") ?? "all"
const outDir = getArg("--out-dir") ?? "/tmp/open-tas-ext-batch34/ext_js_velocity_rush/runs"

if (mode === "replay") {
  const fp = getArg("--replay")
  if (!fp) throw new Error("Missing --replay <file>")
  const doc = JSON.parse(readFileSync(fp, "utf8"))
  const scen = SCENARIOS[doc.level_id]
  if (!scen) throw new Error(`Unknown scenario ${doc.level_id}`)
  verifyDoubleRun(scen, doc.actions, doc.determinism_hash, doc.extra.actions_sha256)
  process.exit(0)
}

const scenList = scenArg === "all" ? Object.values(SCENARIOS) : [SCENARIOS[scenArg]]
const summary: Record<string, unknown> = {}

for (const scen of scenList) {
  if (!scen) throw new Error(`Unknown scenario: ${scenArg}`)
  const entry: Record<string, unknown> = {}

  if (mode === "baseline" || mode === "both") {
    const bp = defaultBaselineParams()
    const br = runSimulation(scen, makePolicy(bp, scen), null, true)
    verifyDoubleRun(scen, br.actions!, br.determinismHash, br.actionsSha256)
    const bDoc = buildSubmission(scen, "baseline", "baseline_lane_pilot_v1", br, { solver: "lane_pilot_no_nitro" })
    const bPath = `${outDir}/${GAME_ID}_baseline_${scen.id}.json`
    writeFileSync(bPath, JSON.stringify(bDoc))
    entry.baseline = {
      path: bPath,
      finish_ticks: br.finishTicks,
      finish_time_s: br.finishTimeS,
      lap_times_s: br.lapTimesS,
      impacts: br.impacts,
      wall_hits: br.wallHits,
      respawns: br.respawns,
      drift_ticks: br.driftTicks,
      nitro_ticks: br.nitroTicks,
      avg_speed_ms: br.avgSpeed,
      max_speed_ms: br.maxSpeed,
      determinism_hash: br.determinismHash,
      actions_sha256: br.actionsSha256,
    }
    console.log(`[${scen.id}] BASELINE saved: ${br.finishTicks}t (${br.finishTimeS}s), impacts=${br.impacts}, respawns=${br.respawns}`)
  }

  if (mode === "tas" || mode === "both") {
    const opt = optimizeScenario(scen)
    verifyDoubleRun(scen, opt.result.actions!, opt.result.determinismHash, opt.result.actionsSha256)
    const tDoc = buildSubmission(scen, "tas", "tas_apex_coord_v1", opt.result, {
      solver: "global_grid_apex_nitro_plus_24sector_coord_descent",
      search_evals: opt.evals,
      best_params: opt.params,
    })
    const tPath = `${outDir}/${GAME_ID}_tas_${scen.id}.json`
    writeFileSync(tPath, JSON.stringify(tDoc))
    entry.tas = {
      path: tPath,
      finish_ticks: opt.result.finishTicks,
      finish_time_s: opt.result.finishTimeS,
      lap_times_s: opt.result.lapTimesS,
      impacts: opt.result.impacts,
      wall_hits: opt.result.wallHits,
      respawns: opt.result.respawns,
      airborne_ticks: opt.result.airborneTicks,
      drift_ticks: opt.result.driftTicks,
      nitro_ticks: opt.result.nitroTicks,
      avg_speed_ms: opt.result.avgSpeed,
      max_speed_ms: opt.result.maxSpeed,
      search_evals: opt.evals,
      determinism_hash: opt.result.determinismHash,
      actions_sha256: opt.result.actionsSha256,
    }
    console.log(`[${scen.id}] TAS saved: ${opt.result.finishTicks}t (${opt.result.finishTimeS}s), impacts=${opt.result.impacts}, respawns=${opt.result.respawns}, evals=${opt.evals}`)
  }

  summary[scen.id] = entry
}

writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary, null, 2))
console.log("ALL DONE. Summary written.")
