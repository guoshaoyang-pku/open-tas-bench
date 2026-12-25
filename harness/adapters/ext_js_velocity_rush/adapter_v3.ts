import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { Worker, isMainThread, parentPort } from "node:worker_threads"
import { fileURLToPath } from "node:url"
import { PHYS_SEED, RACE, TRACK, VEHICLE } from "../hunghdvn__car-racing/src/config"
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
const MAX_LEGAL_LAT = TRACK.halfWidth + VEHICLE.barrierInset - VEHICLE.vehicleHalf - 0.06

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

const spline = new TrackSpline()
const field = new CoastField(spline)
const probe = new RoadSurfaceProbe(spline, field)
const LAP_LEN = spline.length
const NUM_CP = RACE.totalProgressCheckpoints

const TABLE_N = Math.ceil(LAP_LEN)
const curvTable = new Float64Array(TABLE_N)
for (let i = 0; i < TABLE_N; i++) curvTable[i] = spline.frame(i).curv
function sampleCurv(s: number): number {
  let u = s % LAP_LEN
  if (u < 0) u += LAP_LEN
  return curvTable[Math.min(TABLE_N - 1, Math.floor(u))]
}

interface ParamsV3 {
  lookBase: number
  lookV: number
  headGain: number
  latGain: number
  yawDamp: number
  apexBias: number
  apexLook: number
  apexMax: number
  latClamp: number
  gripFrac: number
  brakeK1: number
  brakeK2: number
  brakeK3: number
  brakeKp: number
  useNitro: boolean
  nitroCurvMax: number
  nitroMinStart: number
  nitroHoldExit: number
  driftCurvMin: number
  driftSpeedMin: number
  driftNitroMax: number
  numSectors: number
  perLap: boolean
  smooth: boolean
  secLat: number[]
  secGrip: number[]
  secNitro: number[]
  secDrift: number[]
}

function cloneParams(p: ParamsV3): ParamsV3 {
  return {
    ...p,
    secLat: [...p.secLat],
    secGrip: [...p.secGrip],
    secNitro: [...p.secNitro],
    secDrift: [...p.secDrift],
  }
}

function exactDoubleSectors(p: ParamsV3, laps: number): ParamsV3 {
  const c = cloneParams(p)
  const groups = p.perLap ? laps : 1
  const dbl = (arr: number[], a: number, b: number) => {
    const out: number[] = []
    for (let i = a; i < b; i++) out.push(arr[i], arr[i])
    return out
  }
  const nLat: number[] = []
  const nGrip: number[] = []
  const nNitro: number[] = []
  const nDrift: number[] = []
  for (let l = 0; l < groups; l++) {
    const a = l * p.numSectors
    const b = a + p.numSectors
    nLat.push(...dbl(p.secLat, a, b))
    nGrip.push(...dbl(p.secGrip, a, b))
    nNitro.push(...dbl(p.secNitro, a, b))
    nDrift.push(...dbl(p.secDrift, a, b))
  }
  c.numSectors = p.numSectors * 2
  c.smooth = false
  c.secLat = nLat
  c.secGrip = nGrip
  c.secNitro = nNitro
  c.secDrift = nDrift
  return c
}

function expandToPerLap(p: ParamsV3, laps: number): ParamsV3 {
  if (p.perLap || laps <= 1) return cloneParams(p)
  const c = cloneParams(p)
  c.perLap = true
  c.secLat = []
  c.secGrip = []
  c.secNitro = []
  c.secDrift = []
  for (let l = 0; l < laps; l++) {
    c.secLat.push(...p.secLat)
    c.secGrip.push(...p.secGrip)
    c.secNitro.push(...p.secNitro)
    c.secDrift.push(...p.secDrift)
  }
  return c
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
  abortOnImpact = false,
  maxAllowedTicks?: number,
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

  const limit = replayActions ? replayActions.length : (maxAllowedTicks ?? scenario.maxTicks)
  let tick = 0
  for (; tick < limit; tick++) {
    const act = replayActions ? replayActions[tick] : policy!(pv, tick, laps, cpsPassed)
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
      if (abortOnImpact) break
    }
    if (pv.respawning && !prevRespawning) respawns++
    prevRespawning = pv.respawning
    if (abortOnImpact && respawns > 0) break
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
  const actionsSha256 = recordActions || replayActions
    ? "sha256:" + createHash("sha256").update(JSON.stringify(acts)).digest("hex")
    : ""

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

function makePolicy(params: ParamsV3, scenario: ScenarioDef): (pv: PlayerVehicle, tick: number, lap: number, cp: number) => Action {
  const N = params.numSectors
  return (pv, _tick, lap, _cp) => {
    const p = pv.phys
    const V = p.tuning
    const s = p.s
    const frac = clamp(s / LAP_LEN, 0, 0.999999)
    const secLocal = Math.min(N - 1, Math.max(0, Math.floor(frac * N)))
    const lapIdx = params.perLap ? Math.min(scenario.laps - 1, lap) : 0
    const sec = lapIdx * N + secLocal
    const spd = p.speed

    let targetLat = params.secLat[sec]
    if (params.apexBias !== 0) {
      const cA = sampleCurv(s + params.apexLook + spd * 0.2)
      const cB = sampleCurv(s + params.apexLook * 0.4)
      const cBlend = Math.abs(cA) > Math.abs(cB) ? cA : cB
      targetLat += clamp(cBlend * params.apexBias, -params.apexMax, params.apexMax)
    }
    targetLat = clamp(targetLat, -params.latClamp, params.latClamp)

    const sRef = s + params.lookBase + spd * params.lookV
    const f = spline.frame(sRef)
    const tx = f.pos.x + f.side.x * targetLat
    const tz = f.pos.z + f.side.z * targetLat
    const latErr = (p.x - tx) * f.side.x + (p.z - tz) * f.side.z
    const headErr = wrapShort(p.yaw - f.yaw)
    const steer = clamp(headErr * params.headGain - latErr * params.latGain - p.yawRate * params.yawDamp, -1, 1)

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

    let handbrake = 0
    if (p.grounded && spd > 18 && pv.nitroVal < params.driftNitroMax) {
      if (params.secDrift[sec] === 1) {
        handbrake = 1
      } else if (params.driftCurvMin < 1 && spd > params.driftSpeedMin) {
        const cNow = Math.abs(sampleCurv(s + 8))
        if (cNow > params.driftCurvMin) handbrake = 1
      }
    }

    let nitro = 0
    if (params.useNitro && params.secNitro[sec] === 1) {
      const cAhead = Math.max(
        Math.abs(sampleCurv(s + 10)),
        Math.abs(sampleCurv(s + 26)),
        Math.abs(sampleCurv(s + 44)),
      )
      const finishLineBurn = lap === scenario.laps - 1 && s > LAP_LEN - 260
      const canStart = pv.nitroActive || pv.nitroVal >= params.nitroMinStart
      if ((cAhead < params.nitroCurvMax || finishLineBurn) && canStart && brake < 0.05) {
        nitro = 1
      }
    }

    return [steer, throttle, brake, handbrake, nitro]
  }
}

function isCleanFinish(r: SimResult): boolean {
  return r.finished && r.impacts === 0 && r.respawns === 0
}

// --- WORKER THREAD ENTRY ---
if (!isMainThread && parentPort) {
  parentPort.on("message", (msg: { id: number; scen: ScenarioDef; params: ParamsV3; maxTicks: number }) => {
    const r = runSimulation(msg.scen, makePolicy(msg.params, msg.scen), null, false, true, msg.maxTicks)
    parentPort!.postMessage({
      id: msg.id,
      ok: isCleanFinish(r),
      finishTicks: r.finishTicks,
      finishTimeS: r.finishTimeS,
      lapTimesS: r.lapTimesS,
      driftTicks: r.driftTicks,
      nitroTicks: r.nitroTicks,
      shortcutEntered: r.shortcutEntered,
      impacts: r.impacts,
      respawns: r.respawns,
    })
  })
} else {
  // --- MAIN THREAD ---
  interface Mutation {
    label: string
    apply: (p: ParamsV3) => ParamsV3
  }
  interface EvalOut {
    id: number
    ok: boolean
    finishTicks: number
    finishTimeS: number
    lapTimesS: number[]
    driftTicks: number
    nitroTicks: number
    shortcutEntered: number
    impacts: number
    respawns: number
  }

  function verifyDoubleRun(scenario: ScenarioDef, actions: Action[], expectedHash: string, expectedActionsSha: string): void {
    const r1 = runSimulation(scenario, null, actions, false, false)
    const r2 = runSimulation(scenario, null, actions, false, false)
    if (r1.determinismHash !== r2.determinismHash || r1.determinismHash !== expectedHash) {
      throw new Error(`Determinism mismatch for ${scenario.id}: r1=${r1.determinismHash} r2=${r2.determinismHash} exp=${expectedHash}`)
    }
    if (r1.actionsSha256 !== r2.actionsSha256 || r1.actionsSha256 !== expectedActionsSha) {
      throw new Error(`Actions SHA mismatch for ${scenario.id}`)
    }
    console.log(`[${scenario.id}] DOUBLE-RUN VERIFIED: ${r1.determinismHash} (${r1.finishTicks}t / ${r1.finishTimeS}s, impacts=${r1.impacts}, respawns=${r1.respawns})`)
  }

  async function main() {
    const args = process.argv.slice(2)
    const getArg = (k: string): string | undefined => {
      const i = args.indexOf(k)
      return i >= 0 ? args[i + 1] : undefined
    }
    const mode = getArg("--mode") ?? "optimize"
    const scenArg = getArg("--scenario") ?? "circuit_2lap_r34"

    if (mode === "replay") {
      const fp = getArg("--replay")!
      const doc = JSON.parse(readFileSync(fp, "utf8"))
      const scen = SCENARIOS[doc.level_id]
      if (!scen) throw new Error(`Unknown scenario ${doc.level_id}`)
      verifyDoubleRun(scen, doc.actions, doc.determinism_hash, doc.extra.actions_sha256)
      return
    }

    const inPath = getArg("--in")!
    const lap1SeedPath = getArg("--lap1-seed")
    const outPath = getArg("--out")!
    const numWorkers = Math.max(1, parseInt(getArg("--workers") ?? "16", 10))
    const scen = SCENARIOS[scenArg]
    if (!scen) throw new Error(`Unknown scenario: ${scenArg}`)

    const selfPath = fileURLToPath(import.meta.url)
    const workers: Worker[] = []
    for (let i = 0; i < numWorkers; i++) workers.push(new Worker(selfPath))

    const evalBatch = async (cands: ParamsV3[], maxTicks: number): Promise<EvalOut[]> => {
      if (cands.length === 0) return []
      return new Promise((resolve) => {
        const results = new Array<EvalOut>(cands.length)
        let nextIdx = 0
        let done = 0
        const onMsg = (w: Worker, msg: EvalOut) => {
          results[msg.id] = msg
          done++
          if (done === cands.length) {
            for (const ww of workers) ww.removeAllListeners("message")
            resolve(results)
            return
          }
          if (nextIdx < cands.length) {
            const id = nextIdx++
            w.postMessage({ id, scen, params: cands[id], maxTicks })
          }
        }
        for (const w of workers) {
          w.on("message", (m: EvalOut) => onMsg(w, m))
          if (nextIdx < cands.length) {
            const id = nextIdx++
            w.postMessage({ id, scen, params: cands[id], maxTicks })
          }
        }
      })
    }

    const t0 = Date.now()
    const inDoc = JSON.parse(readFileSync(inPath, "utf8"))
    const baseTicks: number = inDoc.extra.finish_ticks
    const v1Ticks: number = inDoc.extra.v1_finish_ticks ?? baseTicks
    let bestP: ParamsV3 = cloneParams(inDoc.extra.best_params)
    let bestR = runSimulation(scen, makePolicy(bestP, scen), null, false, false)
    let evals = 1
    console.log(`[${scen.id}] V3 start: ${bestR.finishTicks}t (${bestR.finishTimeS}s, v2.1=${baseTicks}t, v1=${v1Ticks}t) sectors=${bestP.numSectors} perLap=${bestP.perLap} laps=${JSON.stringify(bestR.lapTimesS)} drift=${bestR.driftTicks}t nitro=${bestR.nitroTicks}t sc=${bestR.shortcutEntered} workers=${numWorkers}`)

    // Optional hybrid test: transplant lap 1 from 1lap_r34 v2 into 2lap_r34
    if (lap1SeedPath && scen.laps === 2) {
      const l1Doc = JSON.parse(readFileSync(lap1SeedPath, "utf8"))
      let l1p: ParamsV3 = cloneParams(l1Doc.extra.best_params) // 96 sectors
      let b2 = cloneParams(bestP)
      if (b2.numSectors === 48) b2 = exactDoubleSectors(b2, 2)
      const cands: ParamsV3[] = []
      const labels: string[] = []
      // Hybrid A: keep 2lap globals, take 1lap sec arrays for lap 1
      {
        const h = cloneParams(b2)
        for (let i = 0; i < 96; i++) {
          h.secLat[i] = l1p.secLat[i]
          h.secGrip[i] = l1p.secGrip[i]
          h.secNitro[i] = l1p.secNitro[i]
          h.secDrift[i] = l1p.secDrift[i]
        }
        cands.push(h); labels.push("hybrid_2lapGlob_1lapSec1")
      }
      // Hybrid B: keep 2lap globals, take 1lap sec arrays for lap 1 (no drift)
      {
        const h = cloneParams(b2)
        for (let i = 0; i < 96; i++) {
          h.secLat[i] = l1p.secLat[i]
          h.secGrip[i] = l1p.secGrip[i]
          h.secNitro[i] = l1p.secNitro[i]
          h.secDrift[i] = 0
        }
        cands.push(h); labels.push("hybrid_2lapGlob_1lapSec1_nodrift")
      }
      // Hybrid C: 1lap globals + 1lap sec1 + 2lap sec2
      {
        const h = cloneParams(l1p)
        h.perLap = true
        h.secLat = [...l1p.secLat, ...b2.secLat.slice(96)]
        h.secGrip = [...l1p.secGrip, ...b2.secGrip.slice(96)]
        h.secNitro = [...l1p.secNitro, ...b2.secNitro.slice(96)]
        h.secDrift = [...l1p.secDrift, ...b2.secDrift.slice(96)]
        cands.push(h); labels.push("hybrid_1lapGlob_1lapSec1_2lapSec2")
      }
      // Hybrid D: 1lap globals + 1lap sec1 + 1lap sec2 (both laps identical!)
      {
        const h = expandToPerLap(l1p, 2)
        cands.push(h); labels.push("hybrid_1lap_bothLaps")
      }
      // Hybrid E: 1lap globals + 1lap sec1 + 1lap sec2 (no drift)
      {
        const h = expandToPerLap(l1p, 2)
        h.secDrift = h.secDrift.map(() => 0)
        cands.push(h); labels.push("hybrid_1lap_bothLaps_nodrift")
      }
      const outs = await evalBatch(cands, scen.maxTicks)
      evals += cands.length
      for (let i = 0; i < outs.length; i++) {
        const o = outs[i]
        console.log(`  [${labels[i]}] ok=${o.ok} ticks=${o.finishTicks} (${o.finishTimeS}s) laps=${JSON.stringify(o.lapTimesS)} imp=${o.impacts} drift=${o.driftTicks}t nitro=${o.nitroTicks}t sc=${o.shortcutEntered}`)
        if (o.ok && o.finishTicks < bestR.finishTicks) {
          bestP = cloneParams(cands[i])
          bestR = runSimulation(scen, makePolicy(bestP, scen), null, false, false)
          console.log(`  -> NEW BEST from ${labels[i]}: ${bestR.finishTicks}t (${bestR.finishTimeS}s)`)
        }
      }
    }

    const applyBatchPass = async (label: string, mutations: Mutation[]): Promise<number> => {
      if (mutations.length === 0) return 0
      const cands = mutations.map((m) => m.apply(bestP))
      const outs = await evalBatch(cands, bestR.finishTicks)
      evals += cands.length

      const wins: { idx: number; ticks: number }[] = []
      for (let i = 0; i < outs.length; i++) {
        const o = outs[i]
        if (o.ok && o.finishTicks < bestR.finishTicks) {
          wins.push({ idx: i, ticks: o.finishTicks })
        }
      }
      if (wins.length === 0) {
        console.log(`[${scen.id}] ${label}: tested=${mutations.length} imp=0 best=${bestR.finishTicks}t (${bestR.finishTimeS}s) drift=${bestR.driftTicks}t nitro=${bestR.nitroTicks}t evals=${evals} (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
        return 0
      }

      // Sort best-first and greedily recombine mutations that still strictly improve!
      wins.sort((a, b) => a.ticks - b.ticks)
      // Always take the single best first
      bestP = mutations[wins[0].idx].apply(bestP)
      bestR = runSimulation(scen, makePolicy(bestP, scen), null, false, false)
      let merged = 1
      const maxMerge = Math.min(wins.length, 24)
      for (let k = 1; k < maxMerge; k++) {
        const cand = mutations[wins[k].idx].apply(bestP)
        const r = runSimulation(scen, makePolicy(cand, scen), null, false, true, bestR.finishTicks)
        evals++
        if (isCleanFinish(r) && r.finishTicks < bestR.finishTicks) {
          bestP = cand
          bestR = r
          merged++
        }
      }
      console.log(`[${scen.id}] ${label}: tested=${mutations.length} wins=${wins.length} merged=${merged} best=${bestR.finishTicks}t (${bestR.finishTimeS}s) laps=${JSON.stringify(bestR.lapTimesS)} drift=${bestR.driftTicks}t nitro=${bestR.nitroTicks}t evals=${evals} (${((Date.now() - t0) / 1000).toFixed(1)}s)`)
      return merged
    }

    const sectorMutations = (latSteps: number[], gripMults: number[], doNitro: boolean, doDrift: boolean, doPairs = false): Mutation[] => {
      const muts: Mutation[] = []
      const M = bestP.secLat.length
      const N = bestP.numSectors
      for (let s = 0; s < M; s++) {
        for (const d of latSteps) {
          muts.push({
            label: `lat[${s}]+=${d}`,
            apply: (p) => { const c = cloneParams(p); c.secLat[s] = clamp(c.secLat[s] + d, -MAX_LEGAL_LAT, MAX_LEGAL_LAT); return c },
          })
        }
        for (const m of gripMults) {
          muts.push({
            label: `grip[${s}]*=${m}`,
            apply: (p) => { const c = cloneParams(p); c.secGrip[s] = clamp(c.secGrip[s] * m, 0.5, 12.0); return c },
          })
        }
        if (doNitro) {
          muts.push({
            label: `nitro[${s}]`,
            apply: (p) => { const c = cloneParams(p); c.secNitro[s] = c.secNitro[s] === 1 ? 0 : 1; return c },
          })
        }
        if (doDrift) {
          muts.push({
            label: `drift[${s}]`,
            apply: (p) => { const c = cloneParams(p); c.secDrift[s] = c.secDrift[s] === 1 ? 0 : 1; return c },
          })
        }
        if (doPairs) {
          const lapBase = Math.floor(s / N) * N
          const sNext = lapBase + ((s - lapBase + 1) % N)
          for (const d of [-0.25, 0.25]) {
            muts.push({
              label: `latPair[${s},${sNext}]+=${d}`,
              apply: (p) => {
                const c = cloneParams(p)
                c.secLat[s] = clamp(c.secLat[s] + d, -MAX_LEGAL_LAT, MAX_LEGAL_LAT)
                c.secLat[sNext] = clamp(c.secLat[sNext] + d, -MAX_LEGAL_LAT, MAX_LEGAL_LAT)
                return c
              },
            })
          }
        }
      }
      return muts
    }

    const driftPairMutations = (): Mutation[] => {
      const muts: Mutation[] = []
      const M = bestP.secLat.length
      const N = bestP.numSectors
      for (let s = 0; s < M; s++) {
        const lapBase = Math.floor(s / N) * N
        const sNext = lapBase + ((s - lapBase + 1) % N)
        const midFrac = ((s % N) + 0.5) / N
        const cMax = Math.max(
          Math.abs(sampleCurv(midFrac * LAP_LEN)),
          Math.abs(sampleCurv((midFrac * LAP_LEN + 25) % LAP_LEN)),
        )
        if (cMax < 0.006) continue
        muts.push({
          label: `driftPair[${s},${sNext}]`,
          apply: (p) => {
            const c = cloneParams(p)
            c.secDrift[s] = 1
            c.secDrift[sNext] = 1
            return c
          },
        })
      }
      return muts
    }

    const globalMutations = (): Mutation[] => {
      const muts: Mutation[] = []
      for (const lc of [4.1, 4.35, 4.55, 4.75, 4.9, 5.05, MAX_LEGAL_LAT]) {
        muts.push({ label: `latClamp=${lc}`, apply: (p) => { const c = cloneParams(p); c.latClamp = clamp(lc, 3.0, MAX_LEGAL_LAT); return c } })
      }
      for (const dm of [45, 60, 75, 85, 92, 100]) {
        muts.push({ label: `driftNitroMax=${dm}`, apply: (p) => { const c = cloneParams(p); c.driftNitroMax = dm; return c } })
      }
      for (const ncm of [0.006, 0.009, 0.013, 0.018, 0.024, 0.035, 0.055, 0.12]) {
        for (const nms of [12, 16, 22, 30, 42, 55]) {
          muts.push({ label: `nitro=${ncm}/${nms}`, apply: (p) => { const c = cloneParams(p); c.nitroCurvMax = ncm; c.nitroMinStart = nms; return c } })
        }
      }
      for (const ab of [-160, -80, -30, 30, 80, 160]) {
        muts.push({ label: `apexBias+=${ab}`, apply: (p) => { const c = cloneParams(p); c.apexBias += ab; return c } })
      }
      for (const al of [-6, -3, 3, 6]) {
        muts.push({ label: `apexLook+=${al}`, apply: (p) => { const c = cloneParams(p); c.apexLook = clamp(c.apexLook + al, 2, 50); return c } })
      }
      for (const am of [3.0, 3.6, 4.2, 4.8]) {
        muts.push({ label: `apexMax=${am}`, apply: (p) => { const c = cloneParams(p); c.apexMax = am; return c } })
      }
      for (const hg of [-0.3, -0.15, 0.15, 0.3]) {
        muts.push({ label: `headGain+=${hg}`, apply: (p) => { const c = cloneParams(p); c.headGain = clamp(c.headGain + hg, 1.0, 5.0); return c } })
      }
      for (const lg of [-0.03, -0.015, 0.015, 0.03]) {
        muts.push({ label: `latGain+=${lg}`, apply: (p) => { const c = cloneParams(p); c.latGain = clamp(c.latGain + lg, 0.05, 0.45); return c } })
      }
      for (const yd of [0, 0.02, 0.04, 0.07, 0.11, 0.16]) {
        muts.push({ label: `yawDamp=${yd}`, apply: (p) => { const c = cloneParams(p); c.yawDamp = yd; return c } })
      }
      for (const lb of [-1.2, -0.6, 0.6, 1.2]) {
        for (const lv of [-0.05, 0, 0.05]) {
          muts.push({ label: `look+=${lb}/${lv}`, apply: (p) => { const c = cloneParams(p); c.lookBase = clamp(c.lookBase + lb, 2, 16); c.lookV = clamp(c.lookV + lv, 0.1, 0.7); return c } })
        }
      }
      for (const kp of [0.1, 0.15, 0.2, 0.28, 0.36]) {
        muts.push({ label: `brakeKp=${kp}`, apply: (p) => { const c = cloneParams(p); c.brakeKp = kp; return c } })
      }
      for (const gf of [0.96, 0.985, 1.015, 1.04]) {
        muts.push({ label: `gripFrac*=${gf}`, apply: (p) => { const c = cloneParams(p); c.gripFrac = clamp(c.gripFrac * gf, 0.5, 6.0); return c } })
      }
      return muts
    }

    const runStages = async (tag: string, maxPasses: number, latSteps: number[], gripMults: number[], doNitro: boolean, doDrift: boolean, doPairs = false) => {
      for (let p = 0; p < maxPasses; p++) {
        const imp = await applyBatchPass(`${tag} p${p + 1}`, sectorMutations(latSteps, gripMults, doNitro && p === 0, doDrift && p === 0, doPairs && p === 0))
        if (imp === 0) break
      }
    }

    // --- OPTIMIZATION SCHEDULE ---
    if (bestP.numSectors < 96) {
      bestP = exactDoubleSectors(bestP, scen.laps)
      const rChk = runSimulation(scen, makePolicy(bestP, scen), null, false, false)
      console.log(`[${scen.id}] Exact lift -> ${bestP.numSectors}sec/lap (${bestP.secLat.length} total): ${rChk.finishTicks}t (impacts=${rChk.impacts})`)
    }

    // Stage A: 96 sectors/lap coarse + fine + drift-pair + global polish
    await runStages("L96-coarse", 4, [-0.6, -0.3, 0.3, 0.6], [0.9, 1.12], true, true, true)
    await applyBatchPass("L96-driftPairs", driftPairMutations())
    await applyBatchPass("L96-global", globalMutations())
    await runStages("L96-fine", 4, [-0.2, -0.08, 0.08, 0.2], [0.95, 1.05], true, false, false)

    // Stage B: Exact 2x lift -> 192 sectors/lap (~16.3m/sector!)
    if (bestP.numSectors === 96) {
      bestP = exactDoubleSectors(bestP, scen.laps)
      const rChk = runSimulation(scen, makePolicy(bestP, scen), null, false, false)
      console.log(`[${scen.id}] Exact lift -> ${bestP.numSectors}sec/lap (${bestP.secLat.length} total): ${rChk.finishTicks}t (impacts=${rChk.impacts})`)
    }
    await runStages("L192-fine", 4, [-0.3, -0.12, 0.12, 0.3], [0.94, 1.06], true, false, false)
    await applyBatchPass("L192-global", globalMutations())
    await runStages("L192-ultra", 3, [-0.08, -0.03, 0.03, 0.08], [0.97, 1.03], false, false, false)

    for (const w of workers) await w.terminate()

    const finalR = runSimulation(scen, makePolicy(bestP, scen), null, true, false)
    verifyDoubleRun(scen, finalR.actions!, finalR.determinismHash, finalR.actionsSha256)

    const outDoc = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scen.id,
      rng_seed: PHYS_SEED,
      tick_rate_hz: SIM_HZ,
      actions: finalR.actions ?? [],
      final_score: finalR.finishTimeS,
      frames_or_moves: finalR.finishTicks,
      metric_label: "finish_time_s",
      higher_is_better: false,
      determinism_hash: finalR.determinismHash,
      agent_id: "tas_apex_coord_v3",
      verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      verified_double_run: true,
      extra: {
        scenario: scen.id,
        car_id: scen.carId,
        laps: scen.laps,
        lap_length_m: r3(LAP_LEN),
        checkpoints_total: NUM_CP * scen.laps,
        mode: "tas",
        version: "v3",
        solver: scen.laps === 1
          ? "v3_parallel_exact_lift_96_192sec_pair_drift_nitro_coord_descent"
          : "v3_parallel_hybrid_exact_lift_perlap_96_192sec_pair_drift_nitro_coord_descent",
        v1_finish_ticks: v1Ticks,
        v21_finish_ticks: baseTicks,
        delta_ticks_vs_v1: finalR.finishTicks - v1Ticks,
        delta_ticks_vs_v21: finalR.finishTicks - baseTicks,
        finished: finalR.finished,
        finish_ticks: finalR.finishTicks,
        finish_time_s: finalR.finishTimeS,
        lap_times_s: finalR.lapTimesS,
        crashes: finalR.impacts,
        wall_hits: finalR.wallHits,
        max_impact: finalR.maxImpact,
        respawns: finalR.respawns,
        airborne_ticks: finalR.airborneTicks,
        drift_ticks: finalR.driftTicks,
        nitro_ticks: finalR.nitroTicks,
        shortcut_entered: finalR.shortcutEntered,
        max_speed_ms: finalR.maxSpeed,
        avg_speed_ms: finalR.avgSpeed,
        actions_sha256: finalR.actionsSha256,
        search_evals: evals,
        best_params: bestP,
      },
    }
    writeFileSync(outPath, JSON.stringify(outDoc))
    console.log(`[${scen.id}] V3 FINAL SAVED: ${finalR.finishTicks}t (${finalR.finishTimeS}s vs v2.1 ${baseTicks}t delta=${finalR.finishTicks - baseTicks}t, vs v1 ${v1Ticks}t delta=${finalR.finishTicks - v1Ticks}t), laps=${JSON.stringify(finalR.lapTimesS)}, drift=${finalR.driftTicks}t, nitro=${finalR.nitroTicks}t, sc=${finalR.shortcutEntered}, impacts=${finalR.impacts}, respawns=${finalR.respawns}, avgV=${finalR.avgSpeed}, maxV=${finalR.maxSpeed}, evals=${evals}`)
  }

  main().catch((e) => { console.error(e); process.exit(1) })
}
