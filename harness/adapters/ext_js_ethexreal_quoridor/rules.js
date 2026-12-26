/* 由 scripts/sync-mp.js 从 js/rules.js 同步生成，勿直接修改。 */
/* Quoridor 规则引擎（纯逻辑，无 DOM，可同时运行于浏览器与 Node）。
 *
 * 坐标系约定（全项目统一）：
 *   格子 (r, c)：r=0 为最上一行，c=0 为最左一列，棋盘 9×9。
 *   挡板锚点 (r, c)：r,c ∈ [0,7]，位于「行槽 r」（第 r 与 r+1 行之间）
 *   与「列槽 c」（第 c 与 c+1 列之间）的交点上：
 *     'h'：沿行槽 r 横放，覆盖列 c 与 c+1
 *          —— 阻断 (r,c)↔(r+1,c) 与 (r,c+1)↔(r+1,c+1)
 *     'v'：沿列槽 c 竖放，覆盖行 r 与 r+1
 *          —— 阻断 (r,c)↔(r,c+1) 与 (r+1,c)↔(r+1,c+1)
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIZE = 9;
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const SEATS = {
    south: { r: 8, c: 4, goal: { axis: 'r', v: 0 } },
    north: { r: 0, c: 4, goal: { axis: 'r', v: 8 } },
    west:  { r: 4, c: 0, goal: { axis: 'c', v: 8 } },
    east:  { r: 4, c: 8, goal: { axis: 'c', v: 0 } },
  };

  const wk = (r, c) => r + ',' + c;
  const inBounds = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

  function createGame(config) {
    const players = config.players.map((p) => {
      const s = SEATS[p.seat];
      return {
        seat: p.seat,
        type: p.type || 'human',
        level: p.level || 2,
        r: s.r, c: s.c,
        goal: { axis: s.goal.axis, v: s.goal.v },
        wallsLeft: config.wallsEach,
        moves: 0,
      };
    });
    return {
      n: players.length,
      players,
      walls: [],            // [{r, c, o}] 按放置顺序
      hSet: new Set(),      // 'r,c' 锚点集合
      vSet: new Set(),
      turn: 0,
      winner: null,
      moveCount: 0,
      lastMove: null,
      history: [],
      config,
    };
  }

  function rebuildSets(state) {
    state.hSet.clear();
    state.vSet.clear();
    for (const w of state.walls) (w.o === 'h' ? state.hSet : state.vSet).add(wk(w.r, w.c));
  }

  function addTempWall(state, w) {
    (w.o === 'h' ? state.hSet : state.vSet).add(wk(w.r, w.c));
  }
  function removeTempWall(state, w) {
    (w.o === 'h' ? state.hSet : state.vSet).delete(wk(w.r, w.c));
  }

  /** 从 (r,c) 向 (dr,dc) 走一步是否可行（仅判越界与挡板，不考虑棋子占位）。 */
  function canStep(state, r, c, dr, dc) {
    const nr = r + dr, nc = c + dc;
    if (!inBounds(nr, nc)) return false;
    if (dr === -1) return !(state.hSet.has(wk(r - 1, c)) || state.hSet.has(wk(r - 1, c - 1)));
    if (dr === 1)  return !(state.hSet.has(wk(r, c))     || state.hSet.has(wk(r, c - 1)));
    if (dc === -1) return !(state.vSet.has(wk(r, c - 1)) || state.vSet.has(wk(r - 1, c - 1)));
    return !(state.vSet.has(wk(r, c)) || state.vSet.has(wk(r - 1, c)));
  }

  function isGoal(p, r, c) {
    return p.goal.axis === 'r' ? r === p.goal.v : c === p.goal.v;
  }

  /** 玩家 pi 的全部合法走子目标（含跳跃与官方斜跳规则）。 */
  function legalMoves(state, pi) {
    const p = state.players[pi];
    const occ = new Set();
    state.players.forEach((q, i) => { if (i !== pi) occ.add(q.r * SIZE + q.c); });
    const res = new Map();

    for (const [dr, dc] of DIRS) {
      if (!canStep(state, p.r, p.c, dr, dc)) continue;
      const nr = p.r + dr, nc = p.c + dc;
      if (!occ.has(nr * SIZE + nc)) {
        res.set(nr * SIZE + nc, { r: nr, c: nc });
        continue;
      }
      // 相邻格被其他棋子占据 → 尝试直跳
      const sr = nr + dr, sc = nc + dc;
      if (canStep(state, nr, nc, dr, dc) && !occ.has(sr * SIZE + sc)) {
        res.set(sr * SIZE + sc, { r: sr, c: sc });
        continue;
      }
      // 直跳被挡板/边缘/第三枚棋子阻挡 → 允许斜跳到被跳棋子两侧
      const perps = dr === 0 ? [[-1, 0], [1, 0]] : [[0, -1], [0, 1]];
      for (const [er, ec] of perps) {
        if (!canStep(state, nr, nc, er, ec)) continue;
        const tr = nr + er, tc = nc + ec;
        if (occ.has(tr * SIZE + tc)) continue;
        res.set(tr * SIZE + tc, { r: tr, c: tc });
      }
    }
    return [...res.values()];
  }

  /** 挡板放置合法性。reason ∈ oob | nowalls | occupied | cross | blocks */
  function wallLegal(state, w, pi) {
    if (state.players[pi].wallsLeft <= 0) return { ok: false, reason: 'nowalls' };
    if (!w || (w.o !== 'h' && w.o !== 'v') ||
        !(w.r >= 0 && w.r <= 7 && w.c >= 0 && w.c <= 7)) return { ok: false, reason: 'oob' };

    if (w.o === 'h') {
      if (state.hSet.has(wk(w.r, w.c)) || state.hSet.has(wk(w.r, w.c - 1)) || state.hSet.has(wk(w.r, w.c + 1)))
        return { ok: false, reason: 'occupied' };
      if (state.vSet.has(wk(w.r, w.c))) return { ok: false, reason: 'cross' };
    } else {
      if (state.vSet.has(wk(w.r, w.c)) || state.vSet.has(wk(w.r - 1, w.c)) || state.vSet.has(wk(w.r + 1, w.c)))
        return { ok: false, reason: 'occupied' };
      if (state.hSet.has(wk(w.r, w.c))) return { ok: false, reason: 'cross' };
    }

    // 任何一方都必须保留至少一条通往终点的路线
    addTempWall(state, w);
    let ok = true;
    for (const q of state.players) {
      if (distFrom(state, q.r, q.c, q.goal) === Infinity) { ok = false; break; }
    }
    removeTempWall(state, w);
    return ok ? { ok: true } : { ok: false, reason: 'blocks' };
  }

  /** BFS 最短路（忽略棋子占位——官方封路判定与 AI 距离均按此计算）。 */
  function distFrom(state, r0, c0, goal) {
    const dist = new Int16Array(SIZE * SIZE).fill(-1);
    const q = [r0 * SIZE + c0];
    dist[q[0]] = 0;
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      const r = (cur / SIZE) | 0, c = cur % SIZE;
      if (goal.axis === 'r' ? r === goal.v : c === goal.v) return dist[cur];
      for (const [dr, dc] of DIRS) {
        if (!canStep(state, r, c, dr, dc)) continue;
        const n = (r + dr) * SIZE + (c + dc);
        if (dist[n] === -1) { dist[n] = dist[cur] + 1; q.push(n); }
      }
    }
    return Infinity;
  }

  function shortestDist(state, pi) {
    const p = state.players[pi];
    return distFrom(state, p.r, p.c, p.goal);
  }

  /** 最短路完整格子序列（起点→终点），无路可走时返回 null。 */
  function shortestPath(state, pi) {
    const p = state.players[pi];
    const goal = p.goal;
    const prev = new Int16Array(SIZE * SIZE).fill(-2);
    const start = p.r * SIZE + p.c;
    prev[start] = -1;
    const q = [start];
    let head = 0, end = -1;
    while (head < q.length) {
      const cur = q[head++];
      const r = (cur / SIZE) | 0, c = cur % SIZE;
      if (goal.axis === 'r' ? r === goal.v : c === goal.v) { end = cur; break; }
      for (const [dr, dc] of DIRS) {
        if (!canStep(state, r, c, dr, dc)) continue;
        const n = (r + dr) * SIZE + (c + dc);
        if (prev[n] === -2) { prev[n] = cur; q.push(n); }
      }
    }
    if (end === -1) return null;
    const path = [];
    for (let cur = end; cur !== -1; cur = prev[cur]) path.push({ r: (cur / SIZE) | 0, c: cur % SIZE });
    path.reverse();
    return path;
  }

  function pushSnap(state) {
    state.history.push({
      positions: state.players.map((p) => [p.r, p.c]),
      wallsLeft: state.players.map((p) => p.wallsLeft),
      moves: state.players.map((p) => p.moves),
      wallsLen: state.walls.length,
      turn: state.turn,
      moveCount: state.moveCount,
      winner: state.winner,
      lastMove: state.lastMove,
    });
  }

  function finishTurn(state, pi) {
    state.moveCount++;
    const p = state.players[pi];
    if (state.lastMove.type === 'move' && isGoal(p, p.r, p.c)) {
      state.winner = pi;            // 获胜后 turn 停留在胜者，不再推进
    } else {
      state.turn = (state.turn + 1) % state.n;
    }
  }

  /** 以当前回合方执行动作：{type:'move',to} | {type:'wall',wall} | {type:'pass'} */
  function applyAction(state, action) {
    if (state.winner !== null) return { ok: false, reason: 'over' };
    const pi = state.turn, p = state.players[pi];

    if (action.type === 'move') {
      const t = action.to;
      if (!legalMoves(state, pi).some((m) => m.r === t.r && m.c === t.c))
        return { ok: false, reason: 'illegal' };
      pushSnap(state);
      p.r = t.r; p.c = t.c; p.moves++;
      state.lastMove = { type: 'move', pi, to: { r: t.r, c: t.c } };
      finishTurn(state, pi);
      return { ok: true };
    }

    if (action.type === 'wall') {
      const v = wallLegal(state, action.wall, pi);
      if (!v.ok) return v;
      pushSnap(state);
      const w = { r: action.wall.r, c: action.wall.c, o: action.wall.o };
      state.walls.push(w);
      addTempWall(state, w);
      p.wallsLeft--; p.moves++;
      state.lastMove = { type: 'wall', pi, wall: w };
      finishTurn(state, pi);
      return { ok: true };
    }

    if (action.type === 'pass') {
      if (hasAnyAction(state, pi)) return { ok: false, reason: 'illegal' };
      pushSnap(state);
      state.lastMove = { type: 'pass', pi };
      finishTurn(state, pi);
      return { ok: true };
    }
    return { ok: false, reason: 'illegal' };
  }

  function undo(state) {
    const s = state.history.pop();
    if (!s) return false;
    state.players.forEach((p, i) => {
      p.r = s.positions[i][0]; p.c = s.positions[i][1];
      p.wallsLeft = s.wallsLeft[i]; p.moves = s.moves[i];
    });
    state.walls.length = s.wallsLen;
    rebuildSets(state);
    state.turn = s.turn;
    state.moveCount = s.moveCount;
    state.winner = s.winner;
    state.lastMove = s.lastMove;
    return true;
  }

  function findAnyLegalWall(state, pi) {
    if (state.players[pi].wallsLeft <= 0) return null;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      for (const o of ['h', 'v']) {
        const w = { r, c, o };
        if (wallLegal(state, w, pi).ok) return w;
      }
    }
    return null;
  }

  function hasAnyAction(state, pi) {
    if (legalMoves(state, pi).length > 0) return true;
    return findAnyLegalWall(state, pi) !== null;
  }

  /** 搜索用轻量克隆（不含历史）。 */
  function clone(state) {
    const st = createGame(state.config);
    for (let i = 0; i < state.n; i++) {
      const p = st.players[i], q = state.players[i];
      p.r = q.r; p.c = q.c; p.wallsLeft = q.wallsLeft; p.moves = q.moves;
    }
    st.walls = state.walls.map((w) => ({ r: w.r, c: w.c, o: w.o }));
    rebuildSets(st);
    st.turn = state.turn;
    st.winner = state.winner;
    st.moveCount = state.moveCount;
    st.lastMove = state.lastMove;
    return st;
  }

  function serialize(state) {
    return {
      v: 1,
      config: state.config,
      walls: state.walls,
      players: state.players.map((p) => ({ r: p.r, c: p.c, wallsLeft: p.wallsLeft, moves: p.moves })),
      turn: state.turn,
      winner: state.winner,
      moveCount: state.moveCount,
      lastMove: state.lastMove,
      history: state.history,
    };
  }

  function deserialize(data) {
    const st = createGame(data.config);
    st.walls = data.walls.map((w) => ({ r: w.r, c: w.c, o: w.o }));
    rebuildSets(st);
    data.players.forEach((sp, i) => {
      st.players[i].r = sp.r; st.players[i].c = sp.c;
      st.players[i].wallsLeft = sp.wallsLeft; st.players[i].moves = sp.moves;
    });
    st.turn = data.turn;
    st.winner = data.winner;
    st.moveCount = data.moveCount;
    st.lastMove = data.lastMove;
    st.history = Array.isArray(data.history) ? data.history : [];
    return st;
  }

  return {
    SIZE, DIRS, SEATS,
    createGame, rebuildSets, addTempWall, removeTempWall,
    canStep, isGoal, legalMoves, wallLegal,
    shortestDist, shortestPath,
    applyAction, undo,
    findAnyLegalWall, hasAnyAction,
    clone, serialize, deserialize,
  };
});
