/* 由 scripts/sync-mp.js 从 js/ai.js 同步生成，勿直接修改。 */
/* Quoridor AI。
 * 入门(1)：带随机性的贪心。
 * 进阶(2)：双人 α-β 搜索 2 层；多人 1 层贪心。
 * 大师(3)：双人 α-β 搜索 3 层（迭代加深 + 节点预算兜底）；多人加宽候选的贪心。
 * 评估：双方最短路差 + 剩余挡板差；候选挡板取自对手最短路沿线与己方周边。
 */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./rules.js'));
  else root.AI = factory(root.Rules);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  const BIG = 10000;
  let BUDGET = null; // {n, cap} 搜索工作量预算，超限抛出 {budget:true}

  function spend(k) {
    if (BUDGET && (BUDGET.n += k) > BUDGET.cap) {
      const e = new Error('budget');
      e.budget = true;
      throw e;
    }
  }

  const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

  function chooseAction(state, rng) {
    rng = rng || Math.random;
    const pi = state.turn, p = state.players[pi];
    const level = p.level || 2;
    const moves = R.legalMoves(state, pi);

    // 一步制胜绝不犹豫
    for (const m of moves) if (R.isGoal(p, m.r, m.c)) return { type: 'move', to: m };

    let act = null;
    try {
      if (level === 1) act = easyMove(state, pi, moves, rng);
      else if (state.n === 2) act = searchBest(state, pi, level === 2 ? 2 : 3, level === 2 ? 8 : 12, rng);
      else act = greedyBest(state, pi, level === 3 ? 14 : 8, rng);
    } catch (e) {
      act = null; // 任何意外都退回保底策略，保证引擎永不卡死
    }
    return act || fallback(state, pi, moves, rng);
  }

  function fallback(state, pi, moves, rng) {
    if (moves.length) {
      let best = moves[0], bd = Infinity;
      for (const m of moves) {
        const d = distAfterMove(state, pi, m);
        if (d < bd || (d === bd && rng() < 0.5)) { bd = d; best = m; }
      }
      return { type: 'move', to: best };
    }
    const w = R.findAnyLegalWall(state, pi);
    return w ? { type: 'wall', wall: w } : { type: 'pass' };
  }

  function distAfterMove(state, pi, m) {
    const p = state.players[pi];
    const or = p.r, oc = p.c;
    p.r = m.r; p.c = m.c;
    const d = R.shortestDist(state, pi);
    p.r = or; p.c = oc;
    return d;
  }

  function othersDists(state, pi) {
    const ds = [];
    for (let i = 0; i < state.n; i++) if (i !== pi) ds.push(R.shortestDist(state, i));
    return ds;
  }

  /** 候选挡板：对手最短路沿线可阻断的锚点 + 己方周边防守位，按一步收益排序取前 K。 */
  function candidateWalls(state, forPi, K) {
    if (state.players[forPi].wallsLeft <= 0) return [];
    const seen = new Set();
    const raw = [];
    const push = (r, c, o) => {
      if (r < 0 || r > 7 || c < 0 || c > 7) return;
      const k = o + r + ',' + c;
      if (seen.has(k)) return;
      seen.add(k);
      raw.push({ r, c, o });
    };

    for (let oi = 0; oi < state.n; oi++) {
      if (oi === forPi) continue;
      const path = R.shortestPath(state, oi);
      if (!path) continue;
      for (let i = 0; i + 1 < path.length; i++) {
        const u = path[i], v = path[i + 1];
        if (u.r !== v.r) {
          const gr = Math.min(u.r, v.r);
          push(gr, u.c, 'h'); push(gr, u.c - 1, 'h');
        } else {
          const gc = Math.min(u.c, v.c);
          push(u.r, gc, 'v'); push(u.r - 1, gc, 'v');
        }
      }
    }
    const p = state.players[forPi];
    for (const [r, c, o] of [
      [p.r, p.c, 'v'], [p.r, p.c - 1, 'v'], [p.r - 1, p.c, 'v'], [p.r - 1, p.c - 1, 'v'],
      [p.r, p.c, 'h'], [p.r, p.c - 1, 'h'], [p.r - 1, p.c, 'h'], [p.r - 1, p.c - 1, 'h'],
    ]) push(r, c, o);

    spend(raw.length * 2);
    const baseMine = R.shortestDist(state, forPi);
    const baseOthers = othersDists(state, forPi);
    const scored = [];
    for (const w of raw) {
      if (!R.wallLegal(state, w, forPi).ok) continue;
      R.addTempWall(state, w);
      const dMine = R.shortestDist(state, forPi);
      let gain = 0, j = 0;
      for (let oi = 0; oi < state.n; oi++) {
        if (oi === forPi) continue;
        gain += R.shortestDist(state, oi) - baseOthers[j++];
      }
      R.removeTempWall(state, w);
      const score = gain - 1.1 * (dMine - baseMine);
      if (score > -2) scored.push({ wall: w, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, K);
  }

  function easyMove(state, pi, moves, rng) {
    const p = state.players[pi];
    const roll = rng();
    if (roll < 0.2 && p.wallsLeft > 0) {
      const cands = candidateWalls(state, pi, 6);
      if (cands.length) return { type: 'wall', wall: pick(cands, rng).wall };
    }
    if (roll < 0.35 && moves.length) return { type: 'move', to: pick(moves, rng) };
    return fallback(state, pi, moves, rng);
  }

  // ---------- 双人 α-β 搜索 ----------

  function genActions(state, pi, K, rng) {
    const moves = R.legalMoves(state, pi)
      .map((m) => ({ act: { type: 'move', to: m }, key: distAfterMove(state, pi, m) }));
    moves.sort((a, b) => a.key - b.key);
    const acts = moves.map((m) => m.act);
    if (state.players[pi].wallsLeft > 0) {
      for (const c of candidateWalls(state, pi, K)) acts.push({ type: 'wall', wall: c.wall });
    }
    return acts;
  }

  function evalState(state, rng) {
    spend(2);
    const me = state.turn, opp = 1 - me;
    const dm = R.shortestDist(state, me);
    const doo = R.shortestDist(state, opp);
    return (doo - dm)
      + 0.14 * (state.players[me].wallsLeft - state.players[opp].wallsLeft)
      + (rng() - 0.5) * 0.02;
  }

  function nega(state, depth, alpha, beta, K, rng) {
    // 获胜后 turn 停留在胜者；本节点名义上轮到败方行棋 → 对其而言是必败局面
    if (state.winner !== null) return -(BIG + depth);
    if (depth === 0) return evalState(state, rng);
    const acts = genActions(state, state.turn, K, rng);
    if (!acts.length) return evalState(state, rng);
    let best = -Infinity;
    for (const a of acts) {
      if (!R.applyAction(state, a).ok) continue;
      const v = -nega(state, depth - 1, -beta, -alpha, K, rng);
      R.undo(state);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best === -Infinity ? evalState(state, rng) : best;
  }

  function negaRoot(state, depth, K, rng) {
    const acts = genActions(state, state.turn, K, rng);
    let bestVal = -Infinity;
    let bestActs = [];
    for (const a of acts) {
      if (!R.applyAction(state, a).ok) continue;
      const v = -nega(state, depth - 1, -Infinity, Infinity, Math.max(4, (K / 2) | 0), rng);
      R.undo(state);
      if (v > bestVal + 1e-9) { bestVal = v; bestActs = [a]; }
      else if (Math.abs(v - bestVal) <= 1e-9) bestActs.push(a);
    }
    return bestActs.length ? pick(bestActs, rng) : null;
  }

  function searchBest(state, pi, depth, K, rng) {
    let best = null;
    for (let d = 2; d <= depth; d++) {
      const s = R.clone(state); // 每层深度用独立克隆，预算中断也不污染真实棋局
      BUDGET = { n: 0, cap: d <= 2 ? 60000 : 220000 };
      try {
        const r = negaRoot(s, d, K, rng);
        if (r) best = r;
      } catch (e) {
        if (e && e.budget) break;
        BUDGET = null;
        throw e;
      } finally {
        BUDGET = null;
      }
    }
    return best;
  }

  // ---------- 多人（4 人）1 层贪心 ----------

  function greedyBest(state, pi, K, rng) {
    const s = R.clone(state);
    const acts = genActions(s, pi, K, rng);
    let best = null, bv = -Infinity;
    for (const a of acts) {
      if (!R.applyAction(s, a).ok) continue;
      let v;
      if (s.winner === pi) v = BIG;
      else {
        const myD = R.shortestDist(s, pi);
        let minO = Infinity;
        for (let i = 0; i < s.n; i++) if (i !== pi) minO = Math.min(minO, R.shortestDist(s, i));
        v = (minO - myD) + 0.1 * s.players[pi].wallsLeft + (rng() - 0.5) * 0.05;
      }
      R.undo(s);
      if (v > bv) { bv = v; best = a; }
    }
    return best;
  }

  return { chooseAction };
});
