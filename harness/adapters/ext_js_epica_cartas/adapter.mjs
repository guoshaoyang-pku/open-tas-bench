import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { crearCombate, acciones, resolverLegal, ejecutar } from './engine/combate.js'
import { pasoIA } from './engine/ia.js'
import { ataque, copiar, presentes, tiene } from './engine/mesa.js'
import { SCENARIOS } from './scenarios.mjs'

const GAME_ID = 'ext_js_epica_cartas'
const UPSTREAM_REPO = 'AruberutoKun/EPICA-CARTAS-ENGINE'
const COMMIT_SHA = '815b42881130489ed930b8028f3cdf56f5f87fd2'
const LICENSE = 'MIT'
const MAX_ACTIONS = 400
const MAX_TURN_DEPTH = 14
const BEAM_WIDTH = 16
const ROLLOUT_TOP_K = 8

function sha256(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str).digest('hex')
}

function canonicalState(m) {
  const bandoSummary = (b) => ({
    pv: b.pv,
    máximo: b.máximo,
    éter: b.éter,
    límite: b.límite,
    aumentoLímite: b.aumentoLímite ?? 0,
    fatiga: b.fatiga,
    mano: b.mano.map((id) => ({ id, card: m.cartas[id].id })),
    mazo_len: b.mazo.length,
    descarte_len: b.descarte.length,
    agotadas_len: b.agotadas?.length ?? 0,
    fila: b.fila.map((c) =>
      c ? { id: c.id, card: m.cartas[c.id].id, res: c.res, escudo: c.escudo, veneno: c.veneno, furia: c.furia, temporal: c.temporal, oculta: c.oculta, usada: c.usada, equipos: [...c.equipos] } : null
    ),
    soporte: b.soporte.map((id) => (id === null ? null : { id, card: m.cartas[id].id })),
    reliquias: b.reliquias.map((id) => m.cartas[id].id),
  })
  return {
    turno: m.turno,
    activo: m.activo,
    fase: m.fase,
    faseJefe: m.faseJefe ?? -1,
    ganador: m.ganador,
    azar: m.azar,
    bandos: [bandoSummary(m.bandos[0]), bandoSummary(m.bandos[1])],
  }
}

function computeScore(m) {
  const b0 = m.bandos[0]
  const b1 = m.bandos[1]
  if (m.ganador === 0) {
    return 1000 + b0.pv * 10 + Math.max(0, 30 - m.turno) * 5
  }
  if (m.ganador === 1) {
    return Math.max(0, (b1.máximo - Math.max(0, b1.pv)) * 5)
  }
  return 200 + (b0.pv - b1.pv) * 3
}

function evalBoard(m) {
  if (m.ganador === 0) return 100000 + m.bandos[0].pv * 20 - m.turno * 15
  if (m.ganador === 1) return -100000 - Math.max(0, m.bandos[1].pv) * 20 + m.turno * 2
  const sideVal = (lado) => {
    const b = m.bandos[lado]
    let v = b.pv * 6.5 + b.mano.length * 3.0 + b.límite * 1.5
    if (b.pv <= 6) v -= (7 - b.pv) * 8
    for (const id of presentes(b.soporte)) {
      v += m.cartas[id].type === 'reaction' ? 4.5 : 3.0
    }
    for (const c of presentes(b.fila)) {
      const atk = ataque(m, lado, c)
      const res = c.res
      v += 4.5 + atk * 3.2 + res * 1.9 + c.escudo * 2.2
      if (c.veneno > 0) v -= Math.min(res, c.veneno * 2) * 1.8
      if (tiene(m, c, 'Guardia')) v += 3.5
      if (tiene(m, c, 'Arrollar')) v += 1.6
      if (tiene(m, c, 'Furia')) v += 1.5
      if (tiene(m, c, 'Asalto')) v += 2.2
      if (tiene(m, c, 'Volador')) v += 1.8
      if (tiene(m, c, 'A distancia')) v += 1.2
      if (c.oculta) v += 1.8
      if (c.equipos.length) v += c.equipos.length * 2.0
    }
    return v
  }
  return sideVal(0) - sideVal(1) * 1.1
}

function stateSig(m) {
  const b0 = m.bandos[0]
  const b1 = m.bandos[1]
  const f = (b) =>
    b.fila
      .filter(Boolean)
      .map((c) => `${m.cartas[c.id].id}:${c.res}:${c.escudo}:${c.veneno}:${c.temporal}:${c.furia}:${c.usada ? 1 : 0}:${c.oculta ? 1 : 0}:${c.equipos.length}`)
      .sort()
      .join(',')
  return `${m.fase}|${b0.pv}|${b0.éter}|${b0.límite}|${b0.mano.length}|${b0.soporte.filter((x) => x !== null).length}|${f(b0)}||${b1.pv}|${b1.mano.length}|${b1.soporte.filter((x) => x !== null).length}|${f(b1)}`
}

function filterSymmetricActions(m, legales) {
  const seen = new Set()
  const out = []
  for (const a of legales) {
    if (a.tipo === 'jugar') {
      const card = m.cartas[a.id]
      const isZoneFree = card.type === 'creature' || card.type === 'reaction' || card.subtype === 'continuo'
      const key = isZoneFree
        ? `j:${card.id}:${a.objetivos.join(',')}`
        : `j:${card.id}:${a.zona}:${a.objetivos.join(',')}`
      if (seen.has(key)) continue
      seen.add(key)
    }
    out.push(a)
  }
  return out
}

function rolloutAfterPlayerTurn(mStart, maxHalfTurns = 2) {
  const sim = copiar(mStart)
  const startTurn = sim.turno
  let steps = 0
  while (sim.ganador === null && sim.turno - startTurn < maxHalfTurns && steps < 60) {
    pasoIA(sim)
    steps++
  }
  return evalBoard(sim)
}

function planPlayerTurnTAS(rootState) {
  const rootTurn = rootState.turno
  let frontier = [{ state: copiar(rootState), path: [], score: evalBoard(rootState) }]
  const completed = []
  let bestLethal = null

  for (let depth = 0; depth < MAX_TURN_DEPTH && frontier.length > 0; depth++) {
    const nextFrontier = []
    const seen = new Set()

    for (const node of frontier) {
      const legales = filterSymmetricActions(node.state, acciones(node.state))
      if (!legales.length) {
        completed.push(node)
        continue
      }

      for (const a of legales) {
        const ns = copiar(node.state)
        resolverLegal(ns, a)
        const npath = [...node.path, a]

        if (ns.ganador === 0) {
          if (!bestLethal || npath.length < bestLethal.path.length || (npath.length === bestLethal.path.length && ns.bandos[0].pv > bestLethal.state.bandos[0].pv)) {
            bestLethal = { state: ns, path: npath, score: 200000 - npath.length }
          }
          continue
        }
        if (ns.ganador === 1) continue

        if (ns.activo === 1 || ns.turno !== rootTurn) {
          completed.push({ state: ns, path: npath, score: evalBoard(ns) })
          continue
        }

        const sig = stateSig(ns)
        if (seen.has(sig)) continue
        seen.add(sig)
        nextFrontier.push({ state: ns, path: npath, score: evalBoard(ns) })
      }
    }

    if (bestLethal) return bestLethal.path

    nextFrontier.sort((a, b) => b.score - a.score)
    frontier = nextFrontier.slice(0, BEAM_WIDTH)
  }

  for (const node of frontier) {
    const ns = copiar(node.state)
    const npath = [...node.path]
    let guard = 0
    while (ns.ganador === null && ns.activo === 0 && ns.turno === rootTurn && guard < 10) {
      const ls = acciones(ns)
      const pass = ls.find((x) => x.tipo === 'pasar') ?? ls[0]
      if (!pass) break
      resolverLegal(ns, pass)
      npath.push(pass)
      guard++
    }
    if (ns.ganador === 0) return npath
    completed.push({ state: ns, path: npath, score: evalBoard(ns) })
  }

  const uniqCompleted = []
  const seenDone = new Set()
  completed.sort((a, b) => b.score - a.score)
  for (const c of completed) {
    const k = stateSig(c.state)
    if (seenDone.has(k)) continue
    seenDone.add(k)
    uniqCompleted.push(c)
    if (uniqCompleted.length >= ROLLOUT_TOP_K) break
  }

  let best = uniqCompleted[0]
  let bestVal = -Infinity
  for (const cand of uniqCompleted) {
    const val = rolloutAfterPlayerTurn(cand.state, 2)
    if (val > bestVal) {
      bestVal = val
      best = cand
    }
  }
  return best ? best.path : [{ tipo: 'pasar' }]
}

function runPolicy(scenario, policy) {
  const m = crearCombate(scenario.encuentro, scenario.seed, scenario.apertura)
  const actions = []
  let tasCalls = 0
  let p0Actions = 0
  let p1Actions = 0

  while (m.ganador === null && actions.length < MAX_ACTIONS) {
    if (m.activo === 0) {
      if (policy === 'baseline') {
        const stepInfo = { step: actions.length, turn: m.turno, actor: 0, phase: m.fase }
        const a = pasoIA(m)
        actions.push({ ...stepInfo, action: a })
        p0Actions++
      } else {
        tasCalls++
        const plan = planPlayerTurnTAS(m)
        for (const a of plan) {
          if (m.ganador !== null || m.activo !== 0 || actions.length >= MAX_ACTIONS) break
          const stepInfo = { step: actions.length, turn: m.turno, actor: 0, phase: m.fase }
          ejecutar(m, a)
          actions.push({ ...stepInfo, action: a })
          p0Actions++
        }
      }
    } else {
      const stepInfo = { step: actions.length, turn: m.turno, actor: 1, phase: m.fase }
      const a = pasoIA(m)
      actions.push({ ...stepInfo, action: a })
      p1Actions++
    }
  }

  const finalState = canonicalState(m)
  const actionsSha = sha256(JSON.stringify(actions))
  const stateSha = sha256(JSON.stringify(finalState))
  const finalScore = computeScore(m)
  const agentId = policy === 'baseline' ? 'upstream_ia_baseline' : 'tas_beam_lookahead_v1'
  const determinismHash = sha256(
    JSON.stringify({
      game_id: GAME_ID,
      level_id: scenario.id,
      rng_seed: scenario.seed,
      agent_id: agentId,
      winner: m.ganador,
      turn: m.turno,
      frames_or_moves: actions.length,
      final_score: finalScore,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
    })
  )

  return {
    agent_id: agentId,
    winner: m.ganador,
    solved: m.ganador === 0,
    is_cleared: m.ganador === 0,
    turn: m.turno,
    player_hp: m.bandos[0].pv,
    player_max_hp: m.bandos[0].máximo,
    enemy_hp: m.bandos[1].pv,
    enemy_max_hp: m.bandos[1].máximo,
    frames_or_moves: actions.length,
    player_actions: p0Actions,
    enemy_actions: p1Actions,
    tas_search_turns: tasCalls,
    final_score: finalScore,
    actions,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
    determinism_hash: determinismHash,
    final_state: finalState,
  }
}

function verifyReplay(scenario, actions, expectedStateSha) {
  const m = crearCombate(scenario.encuentro, scenario.seed, scenario.apertura)
  for (const entry of actions) {
    ejecutar(m, entry.action)
  }
  const replaySha = sha256(JSON.stringify(canonicalState(m)))
  if (replaySha !== expectedStateSha) {
    throw new Error(`Replay mismatch for ${scenario.id}: ${replaySha} !== ${expectedStateSha}`)
  }
  return replaySha
}

function main() {
  const outDir = process.argv[2] || '/dev/shm/epica_cartas_work/out'
  fs.mkdirSync(outDir, { recursive: true })
  const verifiedAt = new Date().toISOString()
  const rows = []

  for (const sc of SCENARIOS) {
    for (const policy of ['baseline', 'tas']) {
      const t0 = performance.now()
      const r1 = runPolicy(sc, policy)
      const t1 = performance.now()
      const r2 = runPolicy(sc, policy)
      const t2 = performance.now()

      const matchDet = r1.determinism_hash === r2.determinism_hash
      const matchAct = r1.actions_sha256 === r2.actions_sha256
      const matchSt = r1.state_sha256 === r2.state_sha256
      if (!matchDet || !matchAct || !matchSt) {
        throw new Error(`Double-run mismatch on ${sc.id} ${policy}: det=${matchDet} act=${matchAct} st=${matchSt}`)
      }
      verifyReplay(sc, r1.actions, r1.state_sha256)

      const fileName = `${GAME_ID}_${sc.id}_${policy}.json`
      const payload = {
        schema_version: '1.0',
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: sc.id,
        rng_seed: sc.seed,
        tick_rate_hz: 1,
        actions: r1.actions,
        frames_or_moves: r1.frames_or_moves,
        final_score: r1.final_score,
        higher_is_better: true,
        metric_label: 'duel_score',
        determinism_hash: r1.determinism_hash,
        agent_id: r1.agent_id,
        verified_at: verifiedAt,
        verified_double_run: true,
        solved: r1.solved,
        is_cleared: r1.is_cleared,
        notes: `${sc.title} (${policy}). ${r1.solved ? 'Side 0 won' : r1.winner === 1 ? 'Side 1 won' : 'Draw/Timeout'} on turn ${r1.turn} (HP ${r1.player_hp}/${r1.player_max_hp} vs ${r1.enemy_hp}/${r1.enemy_max_hp}). Double-run & action-replay verified on pro5kvrdma2.`,
        extra: {
          upstream_repo: UPSTREAM_REPO,
          license: LICENSE,
          scenario_title: sc.title,
          scenario_description: sc.description,
          policy,
          perfil_ia: sc.encuentro.perfilIA,
          winner: r1.winner,
          turn: r1.turn,
          player_hp: r1.player_hp,
          player_max_hp: r1.player_max_hp,
          enemy_hp: r1.enemy_hp,
          enemy_max_hp: r1.enemy_max_hp,
          player_actions: r1.player_actions,
          enemy_actions: r1.enemy_actions,
          tas_search_turns: r1.tas_search_turns,
          beam_width: policy === 'tas' ? BEAM_WIDTH : 0,
          rollout_top_k: policy === 'tas' ? ROLLOUT_TOP_K : 0,
          actions_sha256: r1.actions_sha256,
          state_sha256: r1.state_sha256,
          double_run_verified: true,
          replay_verified: true,
          run1_elapsed_ms: Number((t1 - t0).toFixed(2)),
          run2_elapsed_ms: Number((t2 - t1).toFixed(2)),
        },
      }
      fs.writeFileSync(path.join(outDir, fileName), JSON.stringify(payload, null, 2) + '\n')
      rows.push({
        scenario: sc.id,
        title: sc.title,
        seed: sc.seed,
        policy,
        agent_id: r1.agent_id,
        winner: r1.winner,
        solved: r1.solved,
        turn: r1.turn,
        moves: r1.frames_or_moves,
        player_hp: r1.player_hp,
        enemy_hp: r1.enemy_hp,
        score: r1.final_score,
        determinism_hash: r1.determinism_hash,
        actions_sha256: r1.actions_sha256,
        state_sha256: r1.state_sha256,
        replay_file: fileName,
        run1_ms: Number((t1 - t0).toFixed(2)),
        run2_ms: Number((t2 - t1).toFixed(2)),
      })
    }
  }

  const summary = {
    game_id: GAME_ID,
    upstream_repo: UPSTREAM_REPO,
    license: LICENSE,
    commit_sha: COMMIT_SHA,
    verified_at: verifiedAt,
    scenarios_count: SCENARIOS.length,
    runs_count: rows.length,
    double_run_verified_all: true,
    baseline_wins: rows.filter((r) => r.policy === 'baseline' && r.solved).length,
    tas_wins: rows.filter((r) => r.policy === 'tas' && r.solved).length,
    rows,
  }
  fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify(summary, null, 2))
}

main()
