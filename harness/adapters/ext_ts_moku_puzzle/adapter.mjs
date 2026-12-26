import crypto from "node:crypto";
import { defineFlow, defineNode, type } from "./upstream/flow/runner/define.ts";
import { compact, entryHash, pushEntry } from "./upstream/flow/runner/journal.ts";
import { createRngView } from "./upstream/model/rng/api.ts";

export const GAME_ID = "ext_ts_moku_puzzle";
export const COMMIT_SHA = "b7f6a047d44f13faafa36f8a391c8a108a8f68bc";
export const UPSTREAM_REPO = "https://github.com/moku-labs/game";

function sha256(text) {
  return "sha256:" + crypto.createHash("sha256").update(text).digest("hex");
}

function nodeName(i) {
  return `n${i}`;
}

/**
 * Generates a guaranteed-solvable 2D graph-based puzzle scenario using the upstream
 * @moku-labs/game RNG stream (xmur3 + mulberry32) and builds a real upstream flow graph
 * via defineNode / defineFlow / type.
 */
function buildPuzzleGraph(scenario) {
  const rngBranch = { seed: scenario.rng_seed, streams: {} };
  const rng = createRngView(rngBranch);
  const s = rng.stream(`puzzle:${scenario.level_id}`);

  const N = scenario.num_nodes;
  const start = 0;
  const goal = N - 1;

  // Deterministic 2D coordinates (just for geometric heuristic tie-breaking)
  const coords = Array.from({ length: N }, (_, i) => ({
    x: i === start ? 0 : i === goal ? 4 : 1 + s.range(0, 3),
    y: i === start ? 0 : i === goal ? 4 : s.range(0, 4),
  }));

  // Assign keys and switches to distinct interior nodes
  const interior = [];
  for (let i = 1; i < N - 1; i++) interior.push(i);
  // Deterministic Fisher-Yates using upstream rng stream
  for (let i = interior.length - 1; i > 0; i--) {
    const j = s.range(0, i);
    const tmp = interior[i];
    interior[i] = interior[j];
    interior[j] = tmp;
  }

  const keyNodes = new Map(); // nodeIdx -> keyBit
  for (let k = 0; k < scenario.num_keys; k++) {
    keyNodes.set(interior[k], k);
  }
  const switchNodes = new Map(); // nodeIdx -> switchBit
  for (let w = 0; w < scenario.num_switches; w++) {
    switchNodes.set(interior[scenario.num_keys + w], w);
  }

  // Adjacency list: edges[u] = [{ to, outcome, reqKeyMask, reqSwitchMask, oneWay }]
  const edges = Array.from({ length: N }, () => []);
  const seen = new Set();

  function addEdge(u, v, reqKeyMask = 0, reqSwitchMask = 0, oneWay = false) {
    if (u === v) return false;
    const key = `${u}->${v}`;
    if (seen.has(key)) return false;
    seen.add(key);
    edges[u].push({
      from: u,
      to: v,
      outcome: `to_${v}`,
      reqKeyMask,
      reqSwitchMask,
      oneWay,
    });
    return true;
  }

  // Backbone spanning path so every interior node is reachable without locks
  for (let i = 0; i < N - 2; i++) {
    addEdge(i, i + 1, 0, 0, false);
    addEdge(i + 1, i, 0, 0, false);
  }

  // Goal entrance requires ALL keys and ALL switches active!
  const goalKeyReq = (1 << scenario.num_keys) - 1;
  const goalSwitchReq = (1 << scenario.num_switches) - 1;
  const gateNode = N - 2;
  addEdge(gateNode, goal, goalKeyReq, goalSwitchReq, true);

  // Add a few cross/extra edges (some optionally locked by an earlier key or switch)
  let added = 0;
  let guard = 0;
  while (added < scenario.extra_edges && guard < 200) {
    guard++;
    const u = s.range(0, N - 2);
    const v = s.range(0, N - 2);
    if (u === v || Math.abs(u - v) === 1) continue;
    const lockKey = scenario.num_keys > 0 && s.range(0, 2) === 0 ? 1 << s.range(0, scenario.num_keys - 1) : 0;
    const lockSw = scenario.num_switches > 0 && s.range(0, 3) === 0 ? 1 << s.range(0, scenario.num_switches - 1) : 0;
    if (addEdge(u, v, lockKey, lockSw, false)) {
      addEdge(v, u, lockKey, lockSw, false);
      added++;
    }
  }

  // Add one-way shortcut/drop edges
  let oneWayAdded = 0;
  guard = 0;
  while (oneWayAdded < scenario.one_way_edges && guard < 200) {
    guard++;
    const u = s.range(1, N - 2);
    const v = s.range(0, N - 2);
    if (u === v) continue;
    if (addEdge(u, v, 0, 0, true)) {
      oneWayAdded++;
    }
  }

  // Sort outgoing edges deterministically by target index
  for (let u = 0; u < N; u++) {
    edges[u].sort((a, b) => a.to - b.to);
  }

  // Construct real upstream @moku-labs/game nodes & flow definition
  const flowNodes = {};
  const flowEdges = {};
  for (let u = 0; u < N; u++) {
    const outcomes = {};
    const edgeTable = {};
    for (const e of edges[u]) {
      outcomes[e.outcome] = type();
      edgeTable[e.outcome] = nodeName(e.to);
    }
    if (u === goal) {
      outcomes.solved = type();
      edgeTable.solved = nodeName(goal);
    }
    flowNodes[nodeName(u)] = defineNode({
      rest: u === start || u === goal,
      over: u === goal,
      checkpoint: u === start || u === goal || keyNodes.has(u),
      outcomes,
    });
    flowEdges[nodeName(u)] = edgeTable;
  }

  const flow = defineFlow(scenario.level_id, {
    nodes: flowNodes,
    start: nodeName(start),
    edges: flowEdges,
  });

  return {
    flow,
    N,
    start,
    goal,
    coords,
    keyNodes,
    switchNodes,
    edges,
    goalKeyReq,
    goalSwitchReq,
    rngStreamsAfterGen: { ...rngBranch.streams },
  };
}

function legalEdges(graph, state) {
  return graph.edges[state.node].filter(
    (e) =>
      (state.keysMask & e.reqKeyMask) === e.reqKeyMask &&
      (state.switchesMask & e.reqSwitchMask) === e.reqSwitchMask
  );
}

function applyEdge(graph, state, edge) {
  const nextKeys =
    graph.keyNodes.has(edge.to) ? state.keysMask | (1 << graph.keyNodes.get(edge.to)) : state.keysMask;
  const nextSwitches =
    graph.switchNodes.has(edge.to)
      ? state.switchesMask ^ (1 << graph.switchNodes.get(edge.to))
      : state.switchesMask;
  return {
    node: edge.to,
    keysMask: nextKeys,
    switchesMask: nextSwitches,
  };
}

function stateKey(state) {
  return `${state.node}|${state.keysMask}|${state.switchesMask}`;
}

/**
 * Optimal BFS solver over the exact (node, keysMask, switchesMask) state space.
 * Returns the shortest deterministic sequence of graph edges from start to goal.
 */
function solveOptimalBfs(graph) {
  const startState = { node: graph.start, keysMask: 0, switchesMask: 0 };
  const startK = stateKey(startState);
  const queue = [{ state: startState, path: [] }];
  const visited = new Set([startK]);

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.state.node === graph.goal) return cur.path;

    for (const edge of legalEdges(graph, cur.state)) {
      const next = applyEdge(graph, cur.state, edge);
      const nk = stateKey(next);
      if (visited.has(nk)) continue;
      visited.add(nk);
      queue.push({ state: next, path: [...cur.path, edge] });
    }
  }
  return null;
}

/**
 * Baseline local greedy DFS agent (no global keys/switches planning).
 * Prefers unvisited physical nodes in ascending index order; backtracks via first legal edge.
 */
function solveBaselineGreedy(graph, maxSteps) {
  let state = { node: graph.start, keysMask: 0, switchesMask: 0 };
  const visitedNodes = new Set([state.node]);
  const visitedStates = new Map([[stateKey(state), 1]]);
  const path = [];

  for (let step = 0; step < maxSteps; step++) {
    if (state.node === graph.goal) break;
    const legal = legalEdges(graph, state);
    if (legal.length === 0) break;

    // If goal is directly legal, take it
    const toGoal = legal.find((e) => e.to === graph.goal);
    let chosen = toGoal;
    if (!chosen) {
      // Otherwise pick first legal edge to an unvisited node
      chosen = legal.find((e) => !visitedNodes.has(e.to));
    }
    if (!chosen) {
      // Otherwise pick edge leading to least-visited (node, keys, switches) state
      chosen = [...legal].sort((a, b) => {
        const ka = stateKey(applyEdge(graph, state, a));
        const kb = stateKey(applyEdge(graph, state, b));
        const va = visitedStates.get(ka) ?? 0;
        const vb = visitedStates.get(kb) ?? 0;
        if (va !== vb) return va - vb;
        return a.to - b.to;
      })[0];
    }

    path.push(chosen);
    state = applyEdge(graph, state, chosen);
    visitedNodes.add(state.node);
    const sk = stateKey(state);
    visitedStates.set(sk, (visitedStates.get(sk) ?? 0) + 1);
  }
  return path;
}

/**
 * Replays a sequence of edges transactionally through the upstream @moku-labs/game
 * journal (pushEntry / entryHash / compact) and computes deterministic hashes.
 */
export async function runMatch(scenario, agentId) {
  const t0 = performance.now();
  const graph = buildPuzzleGraph(scenario);

  let plannedEdges;
  let agentTier;
  if (agentId === "tas_optimal_bfs_v1") {
    agentTier = "tas";
    plannedEdges = solveOptimalBfs(graph) ?? [];
  } else {
    agentTier = "baseline";
    plannedEdges = solveBaselineGreedy(graph, scenario.max_steps);
  }

  // Transactional edge-commit runner using upstream journal.ts
  const runnerState = { journal: [], journalIndex: 0 };
  compact(runnerState);

  let state = { node: graph.start, keysMask: 0, switchesMask: 0 };
  const actions = [];
  const journalDigests = [];
  let stepsTaken = 0;

  for (const edge of plannedEdges) {
    if (stepsTaken >= scenario.max_steps || state.node === graph.goal) break;
    // Draft -> verify legality -> commit on edge
    const legal = legalEdges(graph, state).some((e) => e.from === edge.from && e.to === edge.to);
    if (!legal) break;

    const draft = structuredClone(state);
    const committed = applyEdge(graph, draft, edge);

    const entry = pushEntry(
      runnerState,
      {
        path: `${graph.flow.id}/${nodeName(edge.from)}`,
        outcome: edge.outcome,
        payload: { keysMask: committed.keysMask, switchesMask: committed.switchesMask },
        next: `${graph.flow.id}/${nodeName(edge.to)}`,
        now: stepsTaken + 1,
      },
      1000
    );

    const actionStr = `${nodeName(edge.from)}--${edge.outcome}-->${nodeName(edge.to)}`;
    actions.push(actionStr);
    journalDigests.push(entry.hash);
    state = committed;
    stepsTaken += 1;
  }

  const solved = state.node === graph.goal;
  const finalScore = solved ? stepsTaken : scenario.max_steps;
  const finalStateObj = {
    level_id: scenario.level_id,
    final_node: nodeName(state.node),
    keys_mask: state.keysMask,
    switches_mask: state.switchesMask,
    goal_key_req: graph.goalKeyReq,
    goal_switch_req: graph.goalSwitchReq,
    steps_taken: stepsTaken,
    solved,
    journal_index: runnerState.journalIndex,
    journal_tail_hash: journalDigests.at(-1) ?? entryHash("start", "none", "start"),
    rng_streams: graph.rngStreamsAfterGen,
  };

  const actionsSha = sha256(actions.join("\n"));
  const stateSha = sha256(JSON.stringify(finalStateObj));
  const determinismHash = sha256(
    `${GAME_ID}|${COMMIT_SHA}|${scenario.level_id}|${scenario.rng_seed}|${agentId}|${finalScore}|${solved}|${actionsSha}|${stateSha}`
  );
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(4));

  return {
    schema_version: "1.0",
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.rng_seed,
    tick_rate_hz: 60,
    actions,
    final_score: finalScore,
    frames_or_moves: stepsTaken,
    metric_label: "Graph Edge Commits",
    higher_is_better: false,
    solved,
    determinism_hash: determinismHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: false,
    notes: `Upstream ${UPSTREAM_REPO} (MIT, commit ${COMMIT_SHA.slice(0, 12)}). ${scenario.description} nodes=${graph.N}, keys=${scenario.num_keys}, switches=${scenario.num_switches}, outcome=${solved ? "solved" : "budget_exhausted"}, solved=${solved}, edge_commits=${finalScore}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: "MIT",
      shim: "ts_shim.mjs (Node v22 --experimental-strip-types + extensionless .ts resolve hook; zero DOM, zero GPU)",
      agent_tier: agentTier,
      num_nodes: graph.N,
      num_keys: scenario.num_keys,
      num_switches: scenario.num_switches,
      max_steps: scenario.max_steps,
      description: scenario.description,
      outcome: solved ? "solved" : "budget_exhausted",
      solved,
      final_node: finalStateObj.final_node,
      keys_mask: state.keysMask,
      switches_mask: state.switchesMask,
      journal_index: runnerState.journalIndex,
      journal_tail_hash: finalStateObj.journal_tail_hash,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      double_run_match: false,
      elapsed_sec: elapsedSec,
    },
  };
}
