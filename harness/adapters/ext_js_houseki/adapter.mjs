import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = process.env.HOUSEKI_ENGINE_ROOT || path.join(__dirname, "engine");
const OUT_DIR = process.env.HOUSEKI_OUT_DIR || path.join(__dirname, "runs");
const SUMMARY_PATH = process.env.HOUSEKI_SUMMARY_PATH || path.join(__dirname, "summary.json");

const gs = await import(path.join(ENGINE_ROOT, "gem-swap.js"));
const sc = await import(path.join(ENGINE_ROOT, "stone-collapse.js"));
const mb = await import(path.join(ENGINE_ROOT, "magnetic-blocks.js"));

const COMMIT_SHA = "d87297ad920b0a4297a54c9b2ca3cede141d7c43";
const GAME_ID = "ext_js_houseki";
const VERIFIED_AT = new Date().toISOString();

function sha256(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function stableJson(obj) {
  return JSON.stringify(obj, (_, v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const sorted = {};
      for (const k of Object.keys(v).sort()) sorted[k] = v[k];
      return sorted;
    }
    return v;
  });
}

// ---------------------------------------------------------------------------
// Scenarios (2 per engine: 1 medium/intermediate, 1 hard/expert)
// ---------------------------------------------------------------------------
const SCENARIOS = [
  {
    level_id: "gem_swap_med",
    engine: "gemSwap",
    upstream_id: "swap-f253d83ec28c",
    metric_label: "Score (Gem Swap challenge, higher better; clear bonus)",
    higher_is_better: true,
    tick_rate_hz: 60,
    seed: 101,
  },
  {
    level_id: "gem_swap_hard",
    engine: "gemSwap",
    upstream_id: "swap-64bf761da1d9",
    metric_label: "Score (Gem Swap challenge, higher better; clear bonus)",
    higher_is_better: true,
    tick_rate_hz: 60,
    seed: 102,
  },
  {
    level_id: "stone_collapse_med",
    engine: "stoneCollapse",
    upstream_id: "stone-f647ceba5a9e",
    metric_label: "Score (Stone Collapse clear-all, higher better)",
    higher_is_better: true,
    tick_rate_hz: 60,
    seed: 201,
  },
  {
    level_id: "stone_collapse_hard",
    engine: "stoneCollapse",
    upstream_id: "stone-270d1d5a4287",
    metric_label: "Score (Stone Collapse clear-all, higher better)",
    higher_is_better: true,
    tick_rate_hz: 60,
    seed: 202,
  },
  {
    level_id: "magnetic_blocks_int",
    engine: "magneticBlocks",
    upstream_id: "magnetic-df65e3279a0230b3",
    metric_label: "Score (Magnetic Blocks clear-targets, higher better)",
    higher_is_better: true,
    tick_rate_hz: 60,
    seed: 301,
  },
  {
    level_id: "magnetic_blocks_expert",
    engine: "magneticBlocks",
    upstream_id: "magnetic-1bb64dba930b760c",
    metric_label: "Score (Magnetic Blocks clear-targets, higher better)",
    higher_is_better: true,
    tick_rate_hz: 60,
    seed: 302,
  },
];

// ---------------------------------------------------------------------------
// Engine 1: Gem Swap
// ---------------------------------------------------------------------------
function gsSettle(state) {
  let s = state;
  let ticks = 0;
  while (s.phase !== "ready" && s.phase !== "won" && s.phase !== "lost" && ticks < 240) {
    s = gs.advanceTicks(s, 1).state;
    ticks++;
  }
  return { state: s, ticks };
}

function gsInit(scenario) {
  const lvl = gs.GEM_SWAP_CAMPAIGN.find((l) => l.id === scenario.upstream_id);
  if (!lvl) throw new Error(`Missing gem-swap level: ${scenario.upstream_id}`);
  return { state: gs.createGame(lvl.options), lvl };
}

function gsEval(state) {
  const st = gs.statusOf(state);
  let goalBonus = 0;
  let goalsDone = 0;
  for (const gp of st.goalProgress || []) {
    if (gp.complete) {
      goalBonus += 2500;
      goalsDone++;
    } else if (gp.target > 0) {
      goalBonus += 1200 * (gp.current / gp.target);
    }
  }
  const winBonus = st.outcome === "won" || st.phase === "won" ? 100000 + (st.remainingMoves || 0) * 500 : 0;
  const lossPenalty = st.outcome === "lost" || st.phase === "lost" ? -2000 : 0;
  return winBonus + lossPenalty + goalBonus + (st.score || 0) * 2 + (st.bestChain || 0) * 50 + goalsDone * 200;
}

function gsBoardKey(state) {
  const st = gs.statusOf(state);
  return `${st.score}|${st.remainingMoves}|${(st.goalProgress || []).map((g) => g.current).join(",")}|${state.board.map((c) => (c ? `${c.colour[0]}${c.special ? c.special[0] : ""}${c.seal ? "S" : ""}` : ".")).join("")}`;
}

function gsRunBaseline(scenario) {
  let { state } = gsInit(scenario);
  const actions = [];
  let totalTicks = 0;
  for (let step = 0; step < 30; step++) {
    const st = gs.statusOf(state);
    if (st.phase === "won" || st.phase === "lost" || st.outcome) break;
    const swaps = gs.legalActions(state).filter((a) => a.kind === "swap");
    if (swaps.length === 0) break;
    const chosen = swaps[0];
    const next = gs.applyAction(state, chosen).state;
    const settled = gsSettle(next);
    state = settled.state;
    totalTicks += settled.ticks;
    actions.push(chosen);
  }
  return gsSummarize(state, actions, totalTicks);
}

function gsRunTas(scenario) {
  const { state: initState, lvl } = gsInit(scenario);
  const moveLimit = lvl.challenge.moveLimit || 8;
  const beamWidth = 48;
  let beam = [{ state: initState, actions: [], ticks: 0, score: gsEval(initState) }];
  let best = beam[0];

  for (let depth = 0; depth < moveLimit; depth++) {
    const nextBeam = [];
    const seen = new Set();
    for (const node of beam) {
      const st = gs.statusOf(node.state);
      if (st.phase === "won" || st.outcome === "won") {
        if (node.score > best.score) best = node;
        nextBeam.push(node);
        continue;
      }
      if (st.phase === "lost" || st.outcome === "lost") {
        if (node.score > best.score) best = node;
        continue;
      }
      const swaps = gs.legalActions(node.state).filter((a) => a.kind === "swap");
      for (const act of swaps) {
        const after = gsSettle(gs.applyAction(node.state, act).state);
        const ev = gsEval(after.state);
        const cand = {
          state: after.state,
          actions: [...node.actions, act],
          ticks: node.ticks + after.ticks,
          score: ev,
        };
        if (ev > best.score) best = cand;
        const key = gsBoardKey(after.state);
        if (!seen.has(key)) {
          seen.add(key);
          nextBeam.push(cand);
        }
      }
    }
    if (nextBeam.length === 0) break;
    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, beamWidth);
    const topSt = gs.statusOf(beam[0].state);
    if (topSt.phase === "won" || topSt.outcome === "won") {
      best = beam[0];
      break;
    }
  }
  return gsSummarize(best.state, best.actions, best.ticks);
}

function gsSummarize(state, actions, totalTicks) {
  const st = gs.statusOf(state);
  const solved = st.phase === "won" || st.outcome === "won";
  return {
    actions,
    final_score: st.score,
    frames_or_moves: actions.length,
    solved,
    extra: {
      engine: "gemSwap",
      solved,
      phase: st.phase,
      outcome: st.outcome,
      moves: st.moves,
      remaining_moves: st.remainingMoves,
      best_chain: st.bestChain,
      total_ticks: totalTicks,
      goals_complete: (st.goalProgress || []).filter((g) => g.complete).length,
      goals_total: (st.goalProgress || []).length,
    },
    state_hash: sha256(stableJson(gs.encodeGame(state))),
  };
}

function gsReplay(scenario, actions) {
  let { state } = gsInit(scenario);
  let totalTicks = 0;
  for (const act of actions) {
    const settled = gsSettle(gs.applyAction(state, act).state);
    state = settled.state;
    totalTicks += settled.ticks;
  }
  return gsSummarize(state, actions, totalTicks);
}

// ---------------------------------------------------------------------------
// Engine 2: Stone Collapse
// ---------------------------------------------------------------------------
function scSettle(state) {
  let s = state;
  let ticks = 0;
  while (s.phase !== "ready" && s.phase !== "won" && s.phase !== "lost" && ticks < 240) {
    s = sc.advanceTicks(s, 1).state;
    ticks++;
  }
  return { state: s, ticks };
}

function scInit(scenario) {
  return sc.createLevel(scenario.upstream_id);
}

function scUniqueClusters(state) {
  // Deduplicate connected components using board cells
  const w = state.rules.width;
  const h = state.rules.height;
  const legalSet = new Set(sc.legalActions(state).filter((a) => a.kind === "select").map((a) => a.stoneId));
  const idMap = new Map();
  const posMap = new Map();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cell = state.board[y * w + x];
      if (cell) {
        idMap.set(cell.id, cell);
        posMap.set(`${x},${y}`, cell);
      }
    }
  }
  const visited = new Set();
  const reps = [];
  for (const sid of legalSet) {
    if (visited.has(sid)) continue;
    const start = idMap.get(sid);
    if (!start) {
      reps.push(sid);
      continue;
    }
    const q = [start];
    visited.add(start.id);
    while (q.length) {
      const cur = q.pop();
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nb = posMap.get(`${cur.x + dx},${cur.y + dy}`);
        if (nb && nb.colour === start.colour && !visited.has(nb.id)) {
          visited.add(nb.id);
          q.push(nb);
        }
      }
    }
    reps.push(sid);
  }
  return reps;
}

function scApplyCluster(state, stoneId) {
  const s1 = sc.applyAction(state, { kind: "select", stoneId }).state;
  const s2 = sc.applyAction(s1, { kind: "select", stoneId }).state;
  return scSettle(s2);
}

function scEval(state) {
  const st = sc.statusOf(state);
  if (st.phase === "won" || st.remaining === 0) return 1000000 + st.score - st.moves * 10;
  if (st.phase === "lost") return -10000 + st.score - st.remaining * 200;
  // Heuristic: reward score, fewer remaining stones, and penalize singleton colours
  const counts = {};
  for (const c of state.board) {
    if (c) counts[c.colour] = (counts[c.colour] || 0) + 1;
  }
  let singletonPenalty = 0;
  for (const k of Object.keys(counts)) {
    if (counts[k] === 1) singletonPenalty += 500;
  }
  return st.score * 2 - st.remaining * 80 - singletonPenalty + scUniqueClusters(state).length * 25;
}

function scBoardKey(state) {
  return state.board.map((c) => (c ? c.colour[0] : ".")).join("");
}

function scRunBaseline(scenario) {
  let state = scInit(scenario);
  const actions = [];
  let totalTicks = 0;
  for (let step = 0; step < 30; step++) {
    const st = sc.statusOf(state);
    if (st.phase === "won" || st.phase === "lost") break;
    const legal = sc.legalActions(state).filter((a) => a.kind === "select");
    if (legal.length === 0) break;
    const sid = legal[0].stoneId;
    const settled = scApplyCluster(state, sid);
    state = settled.state;
    totalTicks += settled.ticks;
    actions.push({ kind: "select", stoneId: sid }, { kind: "select", stoneId: sid });
  }
  return scSummarize(state, actions, totalTicks);
}

function scRunTas(scenario) {
  const initState = scInit(scenario);
  const beamWidth = 96;
  let beam = [{ state: initState, actions: [], ticks: 0, score: scEval(initState) }];
  let best = beam[0];

  for (let depth = 0; depth < 24; depth++) {
    const nextBeam = [];
    const seen = new Set();
    let anyExpanded = false;
    for (const node of beam) {
      const st = sc.statusOf(node.state);
      if (st.phase === "won") {
        if (node.score > best.score) best = node;
        continue;
      }
      if (st.phase === "lost") {
        if (node.score > best.score) best = node;
        continue;
      }
      const reps = scUniqueClusters(node.state);
      if (reps.length === 0) {
        if (node.score > best.score) best = node;
        continue;
      }
      anyExpanded = true;
      for (const sid of reps) {
        const after = scApplyCluster(node.state, sid);
        const ev = scEval(after.state);
        const cand = {
          state: after.state,
          actions: [...node.actions, { kind: "select", stoneId: sid }, { kind: "select", stoneId: sid }],
          ticks: node.ticks + after.ticks,
          score: ev,
        };
        if (ev > best.score) best = cand;
        const key = scBoardKey(after.state);
        if (!seen.has(key)) {
          seen.add(key);
          nextBeam.push(cand);
        }
      }
    }
    if (!anyExpanded || nextBeam.length === 0) break;
    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, beamWidth);
    if (sc.statusOf(best.state).phase === "won" && depth >= 6) break;
  }
  return scSummarize(best.state, best.actions, best.ticks);
}

function scSummarize(state, actions, totalTicks) {
  const st = sc.statusOf(state);
  const solved = st.phase === "won" || st.remaining === 0;
  return {
    actions,
    final_score: st.score,
    frames_or_moves: Math.floor(actions.length / 2),
    solved,
    extra: {
      engine: "stoneCollapse",
      solved,
      phase: st.phase,
      moves: st.moves,
      removed: st.removed,
      remaining: st.remaining,
      total_ticks: totalTicks,
    },
    state_hash: sha256(stableJson(sc.encodeGame(state))),
  };
}

function scReplay(scenario, actions) {
  let state = scInit(scenario);
  let totalTicks = 0;
  for (let i = 0; i < actions.length; i += 2) {
    const settled = scApplyCluster(state, actions[i].stoneId);
    state = settled.state;
    totalTicks += settled.ticks;
  }
  return scSummarize(state, actions, totalTicks);
}

// ---------------------------------------------------------------------------
// Engine 3: Magnetic Blocks
// ---------------------------------------------------------------------------
function mbSettle(state) {
  let s = state;
  let ticks = 0;
  while (s.phase !== "falling" && s.phase !== "won" && s.phase !== "lost" && ticks < 300) {
    s = mb.advanceTicks(s, 1).state;
    ticks++;
  }
  return { state: s, ticks };
}

function mbInit(scenario) {
  return mb.createLevel(scenario.upstream_id);
}

function mbApplyMacro(state, macro) {
  let s = state;
  const raw = [];
  if (macro.floorOverride) {
    const legal = mb.legalActions(s);
    if (legal.some((a) => a.kind === "set-floor-override" && a.floor === macro.floorOverride)) {
      const act = { kind: "set-floor-override", floor: macro.floorOverride };
      s = mb.applyAction(s, act).state;
      raw.push(act);
    }
  }
  for (let r = 0; r < macro.rotations; r++) {
    const act = { kind: "rotate-clockwise" };
    if (!mb.legalActions(s).some((a) => a.kind === act.kind)) break;
    s = mb.applyAction(s, act).state;
    raw.push(act);
  }
  const shiftAct = macro.shift < 0 ? { kind: "left" } : { kind: "right" };
  for (let i = 0; i < Math.abs(macro.shift); i++) {
    if (!mb.legalActions(s).some((a) => a.kind === shiftAct.kind)) break;
    const prevX = s.active ? s.active.x : null;
    s = mb.applyAction(s, shiftAct).state;
    raw.push(shiftAct);
    if (s.active && s.active.x === prevX) break;
  }
  const drop = { kind: "hard-drop" };
  s = mb.applyAction(s, drop).state;
  raw.push(drop);
  const settled = mbSettle(s);
  return { state: settled.state, ticks: settled.ticks, raw };
}

function mbGenMacros(state) {
  const legal = mb.legalActions(state);
  const floors = [null];
  for (const f of ["calm", "magnetic"]) {
    if (legal.some((a) => a.kind === "set-floor-override" && a.floor === f)) {
      floors.push(f);
    }
  }
  const macros = [];
  for (const floorOverride of floors) {
    for (let rotations = 0; rotations < 4; rotations++) {
      for (let shift = -4; shift <= 4; shift++) {
        macros.push({ floorOverride, rotations, shift });
      }
    }
  }
  return macros;
}

function mbTargetsLeft(state) {
  const goal = state.rules?.goal;
  if (!goal || goal.kind !== "clear-targets") return 0;
  const targetSet = new Set(goal.targetIds || []);
  let left = 0;
  for (const b of state.board || []) {
    if (b && targetSet.has(b.id)) left++;
  }
  return left;
}

function mbEval(state) {
  const st = mb.statusOf(state);
  const tLeft = mbTargetsLeft(state);
  if (st.phase === "won") return 1000000 + st.score * 2 - st.placements * 50;
  if (st.phase === "lost") return -50000 + st.score - tLeft * 1000;
  const occupied = (state.board || []).filter(Boolean).length;
  return st.score * 2 - tLeft * 1500 + (st.maxChain || 0) * 150 - occupied * 10;
}

function mbStateKey(state) {
  const boardKey = (state.board || []).map((c) => (c ? `${c.id}:${c.colour[0]}` : ".")).join("");
  const actCol = state.active ? state.active.gems.map((g) => g.colour[0]).join("") : "-";
  return `${state.phase}|${state.floor}|${state.score}|${actCol}|${boardKey}`;
}

function mbRunBaseline(scenario) {
  let state = mbInit(scenario);
  const actions = [];
  let totalTicks = 0;
  for (let step = 0; step < 20; step++) {
    const st = mb.statusOf(state);
    if (st.phase === "won" || st.phase === "lost") break;
    const res = mbApplyMacro(state, { floorOverride: null, rotations: 0, shift: 0 });
    state = res.state;
    totalTicks += res.ticks;
    actions.push(...res.raw);
  }
  return mbSummarize(state, actions, totalTicks);
}

function mbRunTas(scenario) {
  const initState = mbInit(scenario);
  const beamWidth = 28;
  let beam = [{ state: initState, actions: [], ticks: 0, score: mbEval(initState) }];
  let best = beam[0];

  for (let depth = 0; depth < 12; depth++) {
    const nextBeam = [];
    const seen = new Set();
    let anyExpanded = false;
    for (const node of beam) {
      const st = mb.statusOf(node.state);
      if (st.phase === "won") {
        if (node.score > best.score) best = node;
        continue;
      }
      if (st.phase === "lost") {
        if (node.score > best.score) best = node;
        continue;
      }
      anyExpanded = true;
      for (const macro of mbGenMacros(node.state)) {
        const res = mbApplyMacro(node.state, macro);
        const ev = mbEval(res.state);
        const cand = {
          state: res.state,
          actions: [...node.actions, ...res.raw],
          ticks: node.ticks + res.ticks,
          score: ev,
        };
        if (ev > best.score) best = cand;
        const key = mbStateKey(res.state);
        if (!seen.has(key)) {
          seen.add(key);
          nextBeam.push(cand);
        }
      }
    }
    if (!anyExpanded || nextBeam.length === 0) break;
    nextBeam.sort((a, b) => b.score - a.score);
    beam = nextBeam.slice(0, beamWidth);
    if (mb.statusOf(best.state).phase === "won") break;
  }
  return mbSummarize(best.state, best.actions, best.ticks);
}

function mbSummarize(state, actions, totalTicks) {
  const st = mb.statusOf(state);
  const solved = st.phase === "won";
  return {
    actions,
    final_score: st.score,
    frames_or_moves: st.placements,
    solved,
    extra: {
      engine: "magneticBlocks",
      solved,
      phase: st.phase,
      placements: st.placements,
      max_chain: st.maxChain,
      targets_left: mbTargetsLeft(state),
      floor: st.floor,
      total_ticks: totalTicks,
      raw_actions: actions.length,
    },
    state_hash: sha256(stableJson(mb.encodeGame(state))),
  };
}

function mbReplay(scenario, actions) {
  let state = mbInit(scenario);
  let totalTicks = 0;
  for (const act of actions) {
    state = mb.applyAction(state, act).state;
    if (act.kind === "hard-drop") {
      const settled = mbSettle(state);
      state = settled.state;
      totalTicks += settled.ticks;
    }
  }
  return mbSummarize(state, actions, totalTicks);
}

// ---------------------------------------------------------------------------
// Runner + Double-run determinism verification
// ---------------------------------------------------------------------------
fs.mkdirSync(OUT_DIR, { recursive: true });
const summaryRows = [];

for (const scenario of SCENARIOS) {
  for (const agent of ["baseline", "tas"]) {
    const t0 = performance.now();
    let res;
    if (scenario.engine === "gemSwap") {
      res = agent === "baseline" ? gsRunBaseline(scenario) : gsRunTas(scenario);
    } else if (scenario.engine === "stoneCollapse") {
      res = agent === "baseline" ? scRunBaseline(scenario) : scRunTas(scenario);
    } else {
      res = agent === "baseline" ? mbRunBaseline(scenario) : mbRunTas(scenario);
    }
    const elapsedMs = Math.round(performance.now() - t0);

    // Double-run verification from scratch
    let rep;
    if (scenario.engine === "gemSwap") rep = gsReplay(scenario, res.actions);
    else if (scenario.engine === "stoneCollapse") rep = scReplay(scenario, res.actions);
    else rep = mbReplay(scenario, res.actions);

    const actionsSha = sha256(stableJson(res.actions));
    const repActionsSha = sha256(stableJson(rep.actions));
    const detMatch = res.state_hash === rep.state_hash && actionsSha === repActionsSha && res.final_score === rep.final_score;
    if (!detMatch) {
      throw new Error(`DETERMINISM MISMATCH on ${scenario.level_id} ${agent}: ${res.state_hash} vs ${rep.state_hash}`);
    }

    const detHash = sha256(`${GAME_ID}|${COMMIT_SHA}|${scenario.level_id}|${scenario.seed}|${actionsSha}|${res.state_hash}`);
    const agentId = agent === "baseline" ? "houseki_baseline_first_legal" : "houseki_tas_beam_search";
    const filename = `${GAME_ID}_${scenario.level_id}_${agent}.json`;

    const payload = {
      schema_version: "1.0",
      game_id: GAME_ID,
      commit_sha: COMMIT_SHA,
      level_id: scenario.level_id,
      rng_seed: scenario.seed,
      tick_rate_hz: scenario.tick_rate_hz,
      actions: res.actions,
      final_score: res.final_score,
      frames_or_moves: res.frames_or_moves,
      metric_label: scenario.metric_label,
      higher_is_better: scenario.higher_is_better,
      determinism_hash: detHash,
      agent_id: agentId,
      verified_at: VERIFIED_AT,
      verified_double_run: true,
      notes: `Upstream ${scenario.engine} campaign level ${scenario.upstream_id}; ${agent} agent (${elapsedMs}ms).`,
      extra: {
        ...res.extra,
        upstream_id: scenario.upstream_id,
        actions_sha256: actionsSha,
        state_sha256: res.state_hash,
        solve_ms: elapsedMs,
      },
    };

    fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(payload, null, 2) + "\n");
    summaryRows.push({
      file: filename,
      level_id: scenario.level_id,
      engine: scenario.engine,
      upstream_id: scenario.upstream_id,
      agent,
      solved: res.solved,
      final_score: res.final_score,
      frames_or_moves: res.frames_or_moves,
      solve_ms: elapsedMs,
      determinism_hash: detHash,
      actions_sha256: actionsSha,
      state_sha256: res.state_hash,
      verified_double_run: true,
    });
    console.log(`[OK] ${filename} | solved=${res.solved} score=${res.final_score} moves=${res.frames_or_moves} ms=${elapsedMs} hash=${detHash.slice(0, 18)}...`);
  }
}

fs.writeFileSync(SUMMARY_PATH, JSON.stringify({
  game_id: GAME_ID,
  upstream_repo: "johnmorrisdotca/houseki",
  commit_sha: COMMIT_SHA,
  license: "MIT",
  node_version: process.version,
  verified_at: VERIFIED_AT,
  total_runs: summaryRows.length,
  cleared_runs: summaryRows.filter((r) => r.solved).length,
  runs: summaryRows,
}, null, 2) + "\n");
console.log(`=== DONE: ${summaryRows.length} verified runs, ${summaryRows.filter((r) => r.solved).length}/${summaryRows.length} cleared ===`);
