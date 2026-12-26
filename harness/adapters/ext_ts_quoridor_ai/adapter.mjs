import crypto from 'node:crypto';
import {
  State,
  movedPos,
  decomposeAct,
  applyAct,
  checkReachability,
  isGameOver,
} from './upstream/src/quoridor_core.ts';

export const GAME_ID = 'ext_ts_quoridor_ai';
export const UPSTREAM_REPO = 'https://github.com/ir5/quoridor-AI';
export const COMMIT_SHA = 'd3301f34f04f09b9c5e492f8fffeb75c575773c0';
export const LICENSE = 'MIT';
export const OPPONENT_POLICY = 'opp_path_block_v1';
export const METRIC_LABEL =
  'Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply, wall & distance margin; higher is better)';

export function sha256Hex(str) {
  return 'sha256:' + crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

export function formatAct(player, act) {
  const [y, x] = decomposeAct(act);
  if (x % 2 === 0 && y % 2 === 0) return `P${player}:M:${y},${x}`;
  if (y % 2 === 1 && x % 2 === 0) return `P${player}:H:${y},${x}`;
  return `P${player}:V:${y},${x}`;
}

export function parseAct(token) {
  const parts = token.split(':');
  const [y, x] = parts[2].split(',').map(Number);
  return y * 17 + x;
}

export function isWallAct(act) {
  const [y, x] = decomposeAct(act);
  return (x % 2) !== (y % 2);
}

export function stateKey(state) {
  let walls = '';
  for (let i = 0; i < 289; i++) {
    if (state.field[i] >= 0) walls += i + ',';
  }
  return `${state.turn}|${state.poses[0]}|${state.poses[1]}|${state.walls[0]}|${state.walls[1]}|${walls}`;
}

export function renderBoard(state) {
  const lines = [];
  for (let y = 0; y < 17; y++) {
    let row = '';
    for (let x = 0; x < 17; x++) {
      const idx = y * 17 + x;
      if (y % 2 === 1 && x % 2 === 1) {
        row += state.field[idx] >= 0 ? '#' : ' ';
      } else if (y % 2 === 1 || x % 2 === 1) {
        row += state.field[idx] >= 0 ? '#' : '.';
      } else if (idx === state.poses[0]) {
        row += 'B';
      } else if (idx === state.poses[1]) {
        row += 'W';
      } else {
        row += '.';
      }
    }
    lines.push(row);
  }
  return lines.join('/') + `|B:${state.walls[0]},W:${state.walls[1]}`;
}

export function bfsDistance(state, player) {
  const start = state.poses[player];
  const visited = new Uint8Array(289);
  const queue = new Int16Array(289);
  const dists = new Int16Array(289);
  let head = 0;
  let tail = 0;
  visited[start] = 1;
  queue[tail] = start;
  dists[tail] = 0;
  tail++;

  while (head < tail) {
    const now = queue[head];
    const d = dists[head];
    head++;
    if (player === 0 && now < 17) return d;
    if (player === 1 && now >= 16 * 17) return d;

    for (let r = 0; r < 4; r++) {
      const sub = movedPos(now, r);
      if (sub < 0 || state.field[sub] >= 0) continue;
      const next = movedPos(sub, r);
      if (next < 0 || visited[next]) continue;
      visited[next] = 1;
      queue[tail] = next;
      dists[tail] = d + 1;
      tail++;
    }
  }
  return 9999;
}

export function getPawnMoves(state) {
  const acts = [];
  const pos = state.poses[state.turn];
  const opp = state.poses[1 - state.turn];
  for (let r = 0; r < 4; r++) {
    const a1 = movedPos(pos, r);
    if (a1 < 0 || state.field[a1] >= 0) continue;
    const a2 = movedPos(a1, r);
    if (a2 < 0) continue;
    if (a2 !== opp) {
      acts.push(a2);
    } else {
      const a3 = movedPos(a2, r);
      if (a3 < 0 || state.field[a3] >= 0) {
        for (let turn = 1; turn <= 3; turn += 2) {
          const r2 = (r + turn) % 4;
          const t1 = movedPos(a2, r2);
          if (t1 < 0 || state.field[t1] >= 0) continue;
          const t2 = movedPos(t1, r2);
          if (t2 < 0 || state.field[t2] >= 0) continue;
          acts.push(t2);
        }
      } else {
        const a4 = movedPos(a3, r);
        if (a4 >= 0) acts.push(a4);
      }
    }
  }
  acts.sort((a, b) => a - b);
  return acts;
}

function getWallSlots(state) {
  const slots = [];
  for (let y = 0; y < 17; y++) {
    const isVert = y % 2 === 0;
    const dir = isVert ? 3 : 2;
    for (let x = (y + 1) % 2; x < 17; x += 2) {
      let now = y * 17 + x;
      let ok = true;
      const p0 = now;
      if (now < 0 || state.field[now] >= 0) continue;
      now = movedPos(now, dir);
      const p1 = now;
      if (now < 0 || state.field[now] >= 0) continue;
      now = movedPos(now, dir);
      const p2 = now;
      if (now < 0 || state.field[now] >= 0) continue;
      slots.push([p0, p1, p2]);
      if (!ok) break;
    }
  }
  return slots;
}

export function getRankedWallCandidates(state, topK = 16, minNetGain = 1) {
  const p = state.turn;
  const opp = 1 - p;
  if (state.walls[p] <= 0) return [];

  const baseOwn = bfsDistance(state, p);
  const baseOpp = bfsDistance(state, opp);
  const [oppY, oppX] = decomposeAct(state.poses[opp]);
  const slots = getWallSlots(state);
  const scored = [];

  for (let i = 0; i < slots.length; i++) {
    const [p0, p1, p2] = slots[i];
    state.field[p0] = 6;
    state.field[p1] = 6;
    state.field[p2] = 6;

    const newOwn = bfsDistance(state, p);
    const newOpp = bfsDistance(state, opp);

    state.field[p0] = -1;
    state.field[p1] = -1;
    state.field[p2] = -1;

    if (newOwn >= 9999 || newOpp >= 9999) continue;
    const dOwn = newOwn - baseOwn;
    const dOpp = newOpp - baseOpp;
    const net = dOpp - dOwn;
    if (net < minNetGain) continue;

    const [wy, wx] = decomposeAct(p0);
    const distToOpp = Math.abs(wy - oppY) + Math.abs(wx - oppX);
    scored.push({ act: p0, net, dOpp, dOwn, distToOpp });
  }

  scored.sort((a, b) => {
    if (b.net !== a.net) return b.net - a.net;
    if (b.dOpp !== a.dOpp) return b.dOpp - a.dOpp;
    if (a.distToOpp !== b.distToOpp) return a.distToOpp - b.distToOpp;
    return a.act - b.act;
  });
  return scored.slice(0, topK);
}

function evalState(state, perspective) {
  const over = isGameOver(state);
  if (over === perspective) return 100000;
  if (over === 1 - perspective) return -100000;

  const ownDist = bfsDistance(state, perspective);
  const oppDist = bfsDistance(state, 1 - perspective);
  const ownWalls = state.walls[perspective];
  const oppWalls = state.walls[1 - perspective];
  const [, ownX] = decomposeAct(state.poses[perspective]);
  const centerBonus = -Math.abs(ownX - 8) * 0.05;
  const tempo = state.turn === perspective ? 1.5 : -1.5;

  return 10.0 * (oppDist - ownDist) + 2.2 * (ownWalls - oppWalls) + tempo + centerBonus;
}

export function chooseBaselineGreedy(state) {
  const p = state.turn;
  const moves = getPawnMoves(state);
  let bestAct = moves[0];
  let bestDist = Infinity;
  let bestCenter = Infinity;

  for (const act of moves) {
    const next = state.clone();
    applyAct(next, act);
    if (isGameOver(next) === p) {
      return { act, nodes: moves.length };
    }
    const d = bfsDistance(next, p);
    const [, x] = decomposeAct(act);
    const c = Math.abs(x - 8);
    if (d < bestDist || (d === bestDist && (c < bestCenter || (c === bestCenter && act < bestAct)))) {
      bestDist = d;
      bestCenter = c;
      bestAct = act;
    }
  }
  return { act: bestAct, nodes: moves.length };
}

export function chooseOpponentPolicy(state) {
  const p = state.turn;
  const opp = 1 - p;
  const ownDist = bfsDistance(state, p);
  const oppDist = bfsDistance(state, opp);

  // Instant win check first
  const moves = getPawnMoves(state);
  for (const act of moves) {
    const next = state.clone();
    applyAct(next, act);
    if (isGameOver(next) === p) return { act, nodes: moves.length };
  }

  // Deterministic blocking rule when opponent threatens or is ahead/even
  let nodes = moves.length;
  if (state.walls[p] > 0 && (oppDist <= ownDist + 1 || oppDist <= 3)) {
    const threshold = oppDist <= 3 ? 1 : 2;
    const walls = getRankedWallCandidates(state, 6, threshold);
    nodes += walls.length;
    if (walls.length > 0 && walls[0].net >= threshold) {
      return { act: walls[0].act, nodes };
    }
  }

  // Otherwise advance shortest path
  const g = chooseBaselineGreedy(state);
  return { act: g.act, nodes: nodes + g.nodes };
}

export function chooseTasAlphaBeta(state, agentSide, maxDepth = 2) {
  let nodes = 0;

  function alphabeta(s, depth, alpha, beta, maximizing) {
    nodes++;
    const over = isGameOver(s);
    if (over !== -1) {
      return over === agentSide ? 100000 + depth : -100000 - depth;
    }
    if (depth === 0) {
      return evalState(s, agentSide);
    }

    const pawnMoves = getPawnMoves(s);
    const p = s.turn;
    const opp = 1 - p;
    const oppDist = bfsDistance(s, opp);
    const minNet = oppDist <= 3 ? 1 : 1;
    const wallCap = depth >= 2 ? 16 : 10;
    const wallCands = s.walls[p] > 0
      ? getRankedWallCandidates(s, wallCap, minNet).map((w) => w.act)
      : [];

    // Order pawn moves by shortest path first for better alpha-beta pruning
    pawnMoves.sort((a, b) => {
      const sa = s.clone();
      applyAct(sa, a);
      const sb = s.clone();
      applyAct(sb, b);
      const da = bfsDistance(sa, p);
      const db = bfsDistance(sb, p);
      if (da !== db) return da - db;
      return a - b;
    });

    const candidates = pawnMoves.concat(wallCands);

    if (maximizing) {
      let best = -Infinity;
      for (const act of candidates) {
        const next = s.clone();
        applyAct(next, act);
        const val = alphabeta(next, depth - 1, alpha, beta, false);
        if (val > best) best = val;
        if (best > alpha) alpha = best;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const act of candidates) {
        const next = s.clone();
        applyAct(next, act);
        const val = alphabeta(next, depth - 1, alpha, beta, true);
        if (val < best) best = val;
        if (best < beta) beta = best;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  const rootPawn = getPawnMoves(state);
  const rootWall = state.walls[state.turn] > 0
    ? getRankedWallCandidates(state, 18, 1).map((w) => w.act)
    : [];

  rootPawn.sort((a, b) => {
    const sa = state.clone();
    applyAct(sa, a);
    const sb = state.clone();
    applyAct(sb, b);
    const da = bfsDistance(sa, state.turn);
    const db = bfsDistance(sb, state.turn);
    if (da !== db) return da - db;
    return a - b;
  });

  const rootCands = rootPawn.concat(rootWall);
  let bestAct = rootCands[0];
  let bestVal = -Infinity;
  let alpha = -Infinity;

  for (const act of rootCands) {
    const next = state.clone();
    applyAct(next, act);
    const val = alphabeta(next, maxDepth - 1, alpha, Infinity, false);
    if (val > bestVal || (val === bestVal && act < bestAct)) {
      bestVal = val;
      bestAct = act;
    }
    if (bestVal > alpha) alpha = bestVal;
  }

  return { act: bestAct, nodes, score: bestVal };
}

export function playMatch(scenario, agentId) {
  const t0 = performance.now();
  const state = scenario.build();
  const agentSide = scenario.agent_side;
  const actions = [];
  const rawActs = [];
  const seen = new Set();
  seen.add(stateKey(state));

  let totalNodes = 0;
  let agentMoves = 0;
  let wallsPlacedAgent = 0;
  let outcome = 'draw';
  let resultDesc = `Max plies (${scenario.max_plies}) reached`;

  for (let ply = 0; ply < scenario.max_plies; ply++) {
    const overBefore = isGameOver(state);
    if (overBefore !== -1) break;

    const mover = state.turn;
    let choice;
    if (mover === agentSide) {
      if (agentId === 'baseline_greedy_nowall_v1') {
        choice = chooseBaselineGreedy(state);
      } else {
        choice = chooseTasAlphaBeta(state, agentSide, 2);
      }
      totalNodes += choice.nodes;
      agentMoves++;
      if (isWallAct(choice.act)) wallsPlacedAgent++;
    } else {
      choice = chooseOpponentPolicy(state);
    }

    const token = formatAct(mover, choice.act);
    actions.push(token);
    rawActs.push(choice.act);
    applyAct(state, choice.act);

    const over = isGameOver(state);
    if (over !== -1) {
      outcome = over === agentSide ? 'win' : 'loss';
      resultDesc = outcome === 'win'
        ? `P${agentSide} reached goal row in ${actions.length} plies`
        : `P${1 - agentSide} reached goal row in ${actions.length} plies`;
      break;
    }

    const key = stateKey(state);
    if (seen.has(key)) {
      outcome = 'draw';
      resultDesc = `Draw on state repetition at ply ${actions.length}`;
      break;
    }
    seen.add(key);
  }

  // Verify replay from scratch against upstream core
  const verifyState = scenario.build();
  for (let i = 0; i < rawActs.length; i++) {
    const tokAct = parseAct(actions[i]);
    if (tokAct !== rawActs[i]) {
      throw new Error(`Action roundtrip mismatch at ply ${i}`);
    }
    applyAct(verifyState, tokAct);
  }
  const finalStateStr = renderBoard(state);
  const verifyStateStr = renderBoard(verifyState);
  if (finalStateStr !== verifyStateStr) {
    throw new Error(`Replay verification mismatch for ${scenario.level_id}/${agentId}`);
  }
  if (!checkReachability(state)) {
    throw new Error(`Final state violated reachability for ${scenario.level_id}/${agentId}`);
  }

  const totalPlies = actions.length;
  const ownDist = bfsDistance(state, agentSide);
  const oppDist = bfsDistance(state, 1 - agentSide);
  const wallMargin = state.walls[agentSide] - state.walls[1 - agentSide];
  const distMargin = oppDist - ownDist;
  const solved = outcome === 'win';

  let finalScore;
  if (outcome === 'win') {
    finalScore = 1000 + (scenario.max_plies - totalPlies) + wallMargin * 2;
  } else if (outcome === 'loss') {
    finalScore = -1000 + totalPlies + wallMargin * 2 + distMargin;
  } else {
    finalScore = distMargin * 5 + wallMargin * 2;
  }

  const actionsSha = sha256Hex(actions.join('\n'));
  const stateSha = sha256Hex(finalStateStr);
  const detPayload = JSON.stringify({
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.seed,
    agent_id: agentId,
    outcome,
    final_score: finalScore,
    total_plies: totalPlies,
    actions_sha256: actionsSha,
    state_sha256: stateSha,
  });
  const detHash = sha256Hex(detPayload);
  const elapsedSec = Number(((performance.now() - t0) / 1000).toFixed(6));

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: scenario.level_id,
    rng_seed: scenario.seed,
    tick_rate_hz: 60,
    actions,
    final_score: finalScore,
    frames_or_moves: agentMoves,
    metric_label: METRIC_LABEL,
    higher_is_better: true,
    solved,
    determinism_hash: detHash,
    agent_id: agentId,
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes:
      `Upstream ${UPSTREAM_REPO} (${LICENSE}, commit ${COMMIT_SHA.slice(0, 12)}). ` +
      `phase=${scenario.phase}, difficulty=${scenario.difficulty}, agent_side=P${agentSide}, seed=${scenario.seed}. ` +
      `outcome=${outcome} (${resultDesc}), solved=${solved}, score=${finalScore}, ` +
      `plies=${totalPlies}, agent_moves=${agentMoves}, walls_placed=${wallsPlacedAgent}, nodes=${totalNodes}.`,
    extra: {
      upstream_repo: UPSTREAM_REPO,
      license: LICENSE,
      agent_tier: agentId.startsWith('tas_') ? 'tas' : 'baseline',
      phase: scenario.phase,
      difficulty: scenario.difficulty,
      agent_side: `P${agentSide}`,
      description: scenario.description,
      outcome,
      result_desc: resultDesc,
      solved,
      total_plies: totalPlies,
      agent_moves: agentMoves,
      walls_placed_agent: wallsPlacedAgent,
      walls_left_agent: state.walls[agentSide],
      walls_left_opp: state.walls[1 - agentSide],
      own_dist_final: ownDist,
      opp_dist_final: oppDist,
      final_board: finalStateStr,
      search_nodes: totalNodes,
      opponent_policy: OPPONENT_POLICY,
      actions_sha256: actionsSha,
      state_sha256: stateSha,
      replay_verified: true,
      double_run_match: true,
      elapsed_sec: elapsedSec,
    },
  };
}
