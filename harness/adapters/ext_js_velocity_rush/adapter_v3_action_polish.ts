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

const spline = new TrackSpline()
const field = new CoastField(spline)
const probe = new RoadSurfaceProbe(spline, field)
const LAP_LEN = spline.length
const NUM_CP = RACE.totalProgressCheckpoints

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
  determinismHash: string
  actionsSha256: string
}

function makePlayer(carId: string): PlayerVehicle {
  const pv = new PlayerVehicle(probe)
  if (carId !== "r34") {
    const spec = getSpec(carId)
    pv.phys.setTuning(resolveTuning(spec.stat))
  }
  return pv
}

// Tail extension: if an edited action stream is slightly shorter/longer than needed,
// repeat the last steer with full throttle=1, brake=0, nitro=1 to finish cleanly.
function runActions(
  scenario: ScenarioDef,
  actions: Action[],
  abortOnImpact: boolean,
  maxAllowedTicks: number,
  computeSha: boolean,
): SimResult {
  const pv = makePlayer(scenario.carId)
  const g0 = gridSlot(0, LAP_LEN)
  pv.resetTo(g0.s, 0, g0.lat)

  let lastS = pv.phys.s
  let sU = pv.phys.s
  let laps = 0
  let cpsPassed = 0
  let finished = false
  let finishTicks = maxAllowedTicks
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

  const hash = createHash("sha256")
  const inp: InputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false }

  const limit = Math.min(actions.length, maxAllowedTicks)
  let tick = 0
  for (; tick < limit; tick++) {
    const act = actions[tick]
    const sQ = r3(clamp(act[0], -1, 1))
    const tQ = r3(clamp(act[1], 0, 1))
    const bQ = r3(clamp(act[2], 0, 1))
    const hQ = act[3] ? 1 : 0
    const nQ = act[4] ? 1 : 0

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
  const actionsSha256 = computeSha
    ? "sha256:" + createHash("sha256").update(JSON.stringify(actions.slice(0, finalTicks))).digest("hex")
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
    determinismHash,
    actionsSha256,
  }
}

interface PatchOp {
  type: "brakeScale" | "throttleOne" | "nitroSet" | "steerBump" | "driftSet"
  a: number
  b: number
  val: number
}

function applyOps(base: Action[], ops: PatchOp[]): Action[] {
  const out = base.map((x) => [x[0], x[1], x[2], x[3], x[4]] as Action)
  for (const op of ops) {
    const lo = Math.max(0, Math.floor(op.a))
    const hi = Math.min(out.length, Math.floor(op.b))
    for (let i = lo; i < hi; i++) {
      if (op.type === "brakeScale") {
        out[i][2] = r3(clamp(out[i][2] * op.val, 0, 1))
      } else if (op.type === "throttleOne") {
        out[i][1] = 1
      } else if (op.type === "nitroSet") {
        out[i][4] = op.val ? 1 : 0
      } else if (op.type === "driftSet") {
        out[i][3] = op.val ? 1 : 0
      } else if (op.type === "steerBump") {
        const mid = (lo + hi - 1) * 0.5
        const half = Math.max(1, (hi - lo) * 0.5)
        const w = Math.cos(((i - mid) / half) * (Math.PI * 0.5))
        out[i][0] = r3(clamp(out[i][0] + op.val * w, -1, 1))
      }
    }
  }
  return out
}

function findRuns(actions: Action[], pred: (a: Action) => boolean, gap = 15): [number, number][] {
  const idx: number[] = []
  for (let i = 0; i < actions.length; i++) if (pred(actions[i])) idx.push(i)
  if (idx.length === 0) return []
  const out: [number, number][] = []
  let s = idx[0], e = idx[0]
  for (let k = 1; k < idx.length; k++) {
    if (idx[k] <= e + gap) e = idx[k]
    else { out.push([s, e + 1]); s = e = idx[k] }
  }
  out.push([s, e + 1])
  return out
}

if (!isMainThread && parentPort) {
  let cachedBase: Action[] = []
  let cachedScen: ScenarioDef | null = null
  parentPort.on("message", (msg: { kind: "setBase"; scen: ScenarioDef; base: Action[] } | { kind: "eval"; id: number; ops: PatchOp[]; maxTicks: number }) => {
    if (msg.kind === "setBase") {
      cachedScen = msg.scen
      cachedBase = msg.base
      parentPort!.postMessage({ kind: "ready" })
      return
    }
    const cand = applyOps(cachedBase, msg.ops)
    const r = runActions(cachedScen!, cand, true, msg.maxTicks, false)
    parentPort!.postMessage({
      kind: "res",
      id: msg.id,
      ok: r.finished && r.impacts === 0 && r.respawns === 0,
      finishTicks: r.finishTicks,
      finishTimeS: r.finishTimeS,
      lapTimesS: r.lapTimesS,
    })
  })
} else {
  async function main() {
    const args = process.argv.slice(2)
    const getArg = (k: string): string | undefined => {
      const i = args.indexOf(k)
      return i >= 0 ? args[i + 1] : undefined
    }
    const scenArg = getArg("--scenario")!
    const inPath = getArg("--in")!
    const outPath = getArg("--out")!
    const numWorkers = Math.max(1, parseInt(getArg("--workers") ?? "16", 10))
    const scen = SCENARIOS[scenArg]
    if (!scen) throw new Error(`Unknown scenario: ${scenArg}`)

    const t0 = Date.now()
    const inDoc = JSON.parse(readFileSync(inPath, "utf8"))
    let bestActs: Action[] = inDoc.actions.map((x: Action) => [x[0], x[1], x[2], x[3], x[4]] as Action)
    let bestR = runActions(scen, bestActs, false, scen.maxTicks, true)
    const startTicks = bestR.finishTicks
    const v21Ticks: number = inDoc.extra.v21_finish_ticks ?? startTicks
    const v1Ticks: number = inDoc.extra.v1_finish_ticks ?? startTicks
    console.log(`[${scen.id}] ACTION-POLISH start: ${bestR.finishTicks}t (${bestR.finishTimeS}s, v2.1=${v21Ticks}t, v1=${v1Ticks}t) laps=${JSON.stringify(bestR.lapTimesS)} workers=${numWorkers}`)

    const selfPath = fileURLToPath(import.meta.url)
    const workers: Worker[] = []
    for (let i = 0; i < numWorkers; i++) workers.push(new Worker(selfPath))

    const broadcastBase = async () => {
      await Promise.all(workers.map((w) => new Promise<void>((resolve) => {
        const fn = (m: { kind: string }) => {
          if (m.kind === "ready") { w.off("message", fn); resolve() }
        }
        w.on("message", fn)
        w.postMessage({ kind: "setBase", scen, base: bestActs })
      })))
    }

    const evalOps = async (opsList: PatchOp[][], maxTicks: number): Promise<{ id: number; ok: boolean; finishTicks: number }[]> => {
      if (opsList.length === 0) return []
      return new Promise((resolve) => {
        const res = new Array(opsList.length)
        let next = 0, done = 0
        const handlers = new Map<Worker, (m: any) => void>()
        const cleanup = () => { for (const [w, h] of handlers) w.off("message", h) }
        for (const w of workers) {
          const h = (m: any) => {
            if (m.kind !== "res") return
            res[m.id] = m
            done++
            if (done === opsList.length) { cleanup(); resolve(res); return }
            if (next < opsList.length) {
              const id = next++
              w.postMessage({ kind: "eval", id, ops: opsList[id], maxTicks })
            }
          }
          handlers.set(w, h)
          w.on("message", h)
          if (next < opsList.length) {
            const id = next++
            w.postMessage({ kind: "eval", id, ops: opsList[id], maxTicks })
          }
        }
      })
    }

    let totalEvals = 1
    const runPass = async (label: string, opsList: PatchOp[][]): Promise<number> => {
      if (opsList.length === 0) return 0
      await broadcastBase()
      const outs = await evalOps(opsList, bestR.finishTicks)
      totalEvals += opsList.length
      const wins = outs.filter((o) => o.ok && o.finishTicks < bestR.finishTicks).sort((a, b) => a.finishTicks - b.finishTicks)
      if (wins.length === 0) {
        console.log(`[${scen.id}] ${label}: tested=${opsList.length} imp=0 best=${bestR.finishTicks}t (${bestR.finishTimeS}s) evals=${totalEvals} (${((Date.now()-t0)/1000).toFixed(1)}s)`)
        return 0
      }
      bestActs = applyOps(bestActs, opsList[wins[0].id])
      bestR = runActions(scen, bestActs, false, scen.maxTicks, false)
      bestActs = bestActs.slice(0, bestR.finishTicks)
      let merged = 1
      for (let k = 1; k < Math.min(wins.length, 32); k++) {
        const cand = applyOps(bestActs, opsList[wins[k].id])
        const r = runActions(scen, cand, true, bestR.finishTicks, false)
        totalEvals++
        if (r.finished && r.impacts === 0 && r.respawns === 0 && r.finishTicks < bestR.finishTicks) {
          bestActs = cand.slice(0, r.finishTicks)
          bestR = r
          merged++
        }
      }
      console.log(`[${scen.id}] ${label}: tested=${opsList.length} wins=${wins.length} merged=${merged} best=${bestR.finishTicks}t (${bestR.finishTimeS}s) laps=${JSON.stringify(bestR.lapTimesS)} evals=${totalEvals} (${((Date.now()-t0)/1000).toFixed(1)}s)`)
      return merged
    }

    // Pass 1: Brake-run trimming (head/tail/scale)
    const brakeOps = (): PatchOp[][] => {
      const list: PatchOp[][] = []
      const runs = findRuns(bestActs, (a) => a[2] > 0.01, 10)
      for (const [s, e] of runs) {
        const len = e - s
        list.push([{ type: "brakeScale", a: s, b: e, val: 0 }, { type: "throttleOne", a: s, b: e, val: 1 }])
        list.push([{ type: "brakeScale", a: s, b: e, val: 0.5 }, { type: "throttleOne", a: s, b: e, val: 1 }])
        list.push([{ type: "brakeScale", a: s, b: e, val: 0.8 }])
        for (const k of [4, 8, 16, 28, 44]) {
          if (k >= len) continue
          list.push([{ type: "brakeScale", a: s, b: s + k, val: 0 }, { type: "throttleOne", a: s, b: s + k, val: 1 }])
          list.push([{ type: "brakeScale", a: e - k, b: e, val: 0 }, { type: "throttleOne", a: e - k, b: e, val: 1 }])
        }
      }
      return list
    }
    for (let p = 0; p < 3; p++) if (await runPass(`brake-trim p${p+1}`, brakeOps()) === 0) break

    // Pass 2: Nitro burst shifting & extending
    const nitroOps = (): PatchOp[][] => {
      const list: PatchOp[][] = []
      const runs = findRuns(bestActs, (a) => a[4] === 1, 8)
      for (const [s, e] of runs) {
        for (const k of [10, 25, 50]) {
          if (s - k >= 0) list.push([{ type: "nitroSet", a: s - k, b: s, val: 1 }])
          list.push([{ type: "nitroSet", a: e, b: e + k, val: 1 }])
          list.push([{ type: "nitroSet", a: s, b: s + k, val: 0 }])
          list.push([{ type: "nitroSet", a: e - k, b: e, val: 0 }])
          if (s - k >= 0) list.push([{ type: "nitroSet", a: s - k, b: s, val: 1 }, { type: "nitroSet", a: e - k, b: e, val: 0 }])
          list.push([{ type: "nitroSet", a: s, b: s + k, val: 0 }, { type: "nitroSet", a: e, b: e + k, val: 1 }])
        }
      }
      // Also probe turning ON nitro right after every brake exit
      const br = findRuns(bestActs, (a) => a[2] > 0.05, 10)
      for (const [, e] of br) {
        for (const len of [20, 40, 80]) {
          list.push([{ type: "nitroSet", a: e, b: e + len, val: 1 }])
        }
      }
      return list
    }
    for (let p = 0; p < 3; p++) if (await runPass(`nitro-shift p${p+1}`, nitroOps()) === 0) break

    // Pass 3: Smooth cosine steer bumps every 200 ticks (fine apex & exit lines)
    const steerOps = (step: number, win: number, amps: number[]): PatchOp[][] => {
      const list: PatchOp[][] = []
      for (let t = 0; t < bestActs.length - win; t += step) {
        for (const amp of amps) {
          list.push([{ type: "steerBump", a: t, b: t + win, val: amp }])
        }
      }
      return list
    }
    await runPass("steer-w120", steerOps(120, 120, [-0.15, -0.06, 0.06, 0.15]))
    await runPass("steer-w60", steerOps(60, 60, [-0.12, -0.05, 0.05, 0.12]))
    await runPass("brake-trim final", brakeOps())
    await runPass("nitro-shift final", nitroOps())

    for (const w of workers) await w.terminate()

    // Full double-run verification on final trimmed actions
    const trimmed = bestActs.slice(0, bestR.finishTicks)
    const r1 = runActions(scen, trimmed, false, scen.maxTicks, true)
    const r2 = runActions(scen, trimmed, false, scen.maxTicks, true)
    if (!r1.finished || r1.impacts !== 0 || r1.respawns !== 0) {
      throw new Error(`Final action stream not clean: fin=${r1.finished} imp=${r1.impacts} resp=${r1.respawns}`)
    }
    if (r1.determinismHash !== r2.determinismHash || r1.actionsSha256 !== r2.actionsSha256) {
      throw new Error(`Determinism mismatch on final double-run!`)
    }
    console.log(`[${scen.id}] DOUBLE-RUN VERIFIED: ${r1.determinismHash} (${r1.finishTicks}t / ${r1.finishTimeS}s, impacts=${r1.impacts}, respawns=${r1.respawns})`)

    if (r1.finishTicks < startTicks) {
      const outDoc = {
        ...inDoc,
        actions: trimmed,
        final_score: r1.finishTimeS,
        frames_or_moves: r1.finishTicks,
        determinism_hash: r1.determinismHash,
        agent_id: "tas_apex_action_v3",
        verified_at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        verified_double_run: true,
        extra: {
          ...inDoc.extra,
          version: "v3",
          solver: inDoc.extra.solver + "+direct_action_brake_nitro_steer_polish",
          v1_finish_ticks: v1Ticks,
          v21_finish_ticks: v21Ticks,
          delta_ticks_vs_v1: r1.finishTicks - v1Ticks,
          delta_ticks_vs_v21: r1.finishTicks - v21Ticks,
          finish_ticks: r1.finishTicks,
          finish_time_s: r1.finishTimeS,
          lap_times_s: r1.lapTimesS,
          crashes: r1.impacts,
          wall_hits: r1.wallHits,
          max_impact: r1.maxImpact,
          respawns: r1.respawns,
          airborne_ticks: r1.airborneTicks,
          drift_ticks: r1.driftTicks,
          nitro_ticks: r1.nitroTicks,
          shortcut_entered: r1.shortcutEntered,
          max_speed_ms: r1.maxSpeed,
          avg_speed_ms: r1.avgSpeed,
          actions_sha256: r1.actionsSha256,
          action_polish_evals: totalEvals,
        },
      }
      writeFileSync(outPath, JSON.stringify(outDoc))
      console.log(`[${scen.id}] V3 ACTION-POLISH SAVED: ${r1.finishTicks}t (${r1.finishTimeS}s vs start ${startTicks}t delta=${r1.finishTicks - startTicks}t, vs v2.1 ${v21Ticks}t delta=${r1.finishTicks - v21Ticks}t) laps=${JSON.stringify(r1.lapTimesS)}`)
    } else {
      console.log(`[${scen.id}] No improvement over ${startTicks}t; keeping existing v3 file.`)
    }
  }

  main().catch((e) => { console.error(e); process.exit(1) })
}
