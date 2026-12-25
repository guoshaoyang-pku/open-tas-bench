#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const REPO_ROOT =
  process.env.BOARD_GAMES_ROOT || "/tmp/open-tas-ext-batch40/tripodxu__board-games";
const OUT_DIR = process.argv[2] || "/tmp/open-tas-tripodxu-work/runs";
const GAME_ID = "ext_js_tripodxu_board_games";
const COMMIT_SHA = "b54445e78277b9da4c085b3a1339cb6e7a2f370e";
const VERIFIED_AT = process.env.VERIFIED_AT || new Date().toISOString();

const { games } = await import(pathToFileURL(path.join(REPO_ROOT, "src/core/registry.ts")).href);

fs.mkdirSync(OUT_DIR, { recursive: true });

// Deterministic mulberry32 PRNG (zero Math.random coupling)
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sha256Hex(str) {
  return "sha256:" + crypto.createHash("sha256").update(str).digest("hex");
}

function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    const j = JSON.stringify(value);
    return j === undefined ? "null" : j;
  }
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return "{" + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",") + "}";
}

function boardKey(st) {
  const b = st.board;
  let s = st.turn + "|";
  for (let r = 0; r < b.length; r++) {
    const row = b[r];
    for (let c = 0; c < row.length; c++) {
      s += row[c] || ".";
    }
    s += "/";
  }
  if (st.castling) {
    s += (st.castling.wK ? "K" : "") + (st.castling.wQ ? "Q" : "") + (st.castling.bK ? "k" : "") + (st.castling.bQ ? "q" : "");
  }
  if (st.ep) s += `|ep:${st.ep.r},${st.ep.c}`;
  return s;
}

// Piece values (material scale matching classic centipawn-like ratios)
const VAL_CHECKERS = { P: 100, K: 185 };
const VAL_XIANGQI = { K: 10000, R: 900, C: 450, N: 400, B: 200, A: 200, P: 100 };
const VAL_CHESS = { K: 10000, Q: 900, R: 500, B: 330, N: 320, P: 100 };

function pieceValuesFor(gameName) {
  if (gameName === "checkers") return VAL_CHECKERS;
  if (gameName === "xiangqi") return VAL_XIANGQI;
  return VAL_CHESS;
}

function materialBySide(board, p1Side, vals) {
  let p1 = 0;
  let p2 = 0;
  for (let r = 0; r < board.length; r++) {
    const row = board[r];
    for (let c = 0; c < row.length; c++) {
      const p = row[c];
      if (!p) continue;
      const v = vals[p[1]] || 0;
      if (p[1] === "K" && vals !== VAL_CHECKERS) continue;
      if (p[0] === p1Side) p1 += v;
      else p2 += v;
    }
  }
  return { p1, p2, diff: p1 - p2 };
}

function evalCheckers(st, side) {
  const b = st.board;
  let score = 0;
  let myCount = 0;
  let opCount = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (!p) continue;
      const isWhite = p[0] === "w";
      const isKing = p[1] === "K";
      let v = isKing ? 185 : 100;
      if (!isKing) {
        const adv = isWhite ? 7 - r : r;
        v += adv * 7;
        // Center control bonus
        if (c >= 2 && c <= 5 && r >= 2 && r <= 5) v += 8;
        // Back-row guard bonus
        if ((isWhite && r === 7) || (!isWhite && r === 0)) v += 10;
      } else {
        // Kings prefer center
        const cd = Math.abs(c - 3.5) + Math.abs(r - 3.5);
        v += Math.round((7 - cd) * 4);
      }
      if (p[0] === side) {
        score += v;
        myCount++;
      } else {
        score -= v;
        opCount++;
      }
    }
  }
  if (opCount === 0) return 100000;
  if (myCount === 0) return -100000;
  return score;
}

function evalXiangqi(st, side) {
  const b = st.board;
  let score = 0;
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 9; c++) {
      const p = b[r][c];
      if (!p) continue;
      const isRed = p[0] === "r";
      const t = p[1];
      let v = VAL_XIANGQI[t] || 0;
      const rf = isRed ? r : 9 - r; // 0 = enemy back rank, 9 = own back rank
      const centerDist = Math.abs(c - 4);
      if (t === "P") {
        // Crossed river bonus (rf <= 4)
        if (rf <= 4) v += 80 + (4 - centerDist) * 12 + (4 - rf) * 8;
        else v += (9 - rf) * 5;
      } else if (t === "N") {
        v += (4 - centerDist) * 10 + (rf >= 2 && rf <= 7 ? 15 : 0);
      } else if (t === "R") {
        v += (4 - centerDist) * 6 + (rf <= 3 ? 22 : 0);
      } else if (t === "C") {
        v += (4 - centerDist) * 8 + (rf <= 5 ? 10 : 0);
      }
      if (p[0] === side) score += v;
      else score -= v;
    }
  }
  return score;
}

function evalChess(st, side) {
  const b = st.board;
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (!p) continue;
      const isWhite = p[0] === "w";
      const t = p[1];
      let v = VAL_CHESS[t] || 0;
      const rf = isWhite ? r : 7 - r; // 0 = promo rank, 7 = home rank
      const cd = Math.abs(c - 3.5);
      const rd = Math.abs(r - 3.5);
      if (t === "P") {
        v += (6 - rf) * 10 + Math.round((3.5 - cd) * 4);
        if (rf === 3 || rf === 4) {
          if (c === 3 || c === 4) v += 24;
        }
      } else if (t === "N") {
        v += Math.round((7 - (cd + rd)) * 8);
      } else if (t === "B") {
        v += Math.round((7 - (cd + rd)) * 5);
      } else if (t === "Q") {
        v += Math.round((7 - (cd + rd)) * 2);
      } else if (t === "R") {
        if (rf === 1) v += 22;
        v += Math.round((3.5 - cd) * 2);
      } else if (t === "K") {
        // Keep king tucked on back rank in opening/middlegame
        if (rf === 7 && (c <= 2 || c >= 5)) v += 25;
      }
      if (p[0] === side) score += v;
      else score -= v;
    }
  }
  return score;
}

function evaluate(gameName, st, side) {
  if (gameName === "checkers") return evalCheckers(st, side);
  if (gameName === "xiangqi") return evalXiangqi(st, side);
  return evalChess(st, side);
}

function moveOrderScore(gameName, st, mv, ttNotation) {
  let sc = 0;
  if (mv.notation === ttNotation) sc += 1000000;
  if (gameName === "checkers") {
    if (mv.captured && mv.captured.length > 0) sc += 1000 * mv.captured.length;
    const from = mv.path[0];
    const to = mv.path[mv.path.length - 1];
    const p = st.board[from.r][from.c];
    if (p === "wP" && to.r === 0) sc += 500;
    if (p === "bP" && to.r === 7) sc += 500;
  } else {
    const vals = pieceValuesFor(gameName);
    const victim = st.board[mv.tr]?.[mv.tc];
    const attacker = st.board[mv.fr]?.[mv.fc];
    if (victim) {
      sc += 1000 + (vals[victim[1]] || 0) * 10 - (vals[attacker?.[1]] || 0);
    }
    if (mv.promo) sc += 900;
    if (mv.castle) sc += 120;
  }
  return sc;
}

// Deterministic greedy 1-ply policy mirroring upstream mockPick heuristic (with seeded PRNG tiebreaker)
function pickGreedy(gameName, engine, st, moves, rng) {
  let best = moves[0];
  let bestScore = -1e12;
  const vals = pieceValuesFor(gameName);
  for (const mv of moves) {
    let sc = rng();
    if (gameName === "checkers") {
      sc += (mv.captured ? mv.captured.length : 0) * 10;
      const from = mv.path[0];
      const to = mv.path[mv.path.length - 1];
      const p = st.board[from.r][from.c];
      if (p === "wP" && to.r === 0) sc += 8;
      if (p === "bP" && to.r === 7) sc += 8;
    } else if (gameName === "xiangqi") {
      const cap = st.board[mv.tr]?.[mv.tc];
      if (cap) sc += (vals[cap[1]] || 0) * 0.1;
      const ns = engine.applyMove(st, mv);
      const nsStatus = engine.getStatus(ns);
      if (nsStatus.over && nsStatus.winner === st.turn) sc += 10000;
    } else {
      const cap = st.board[mv.tr]?.[mv.tc];
      if (cap) sc += (vals[cap[1]] || 0) * 0.1;
      if (mv.promo === "Q") sc += 80;
      const ns = engine.applyMove(st, mv);
      const nsStatus = engine.getStatus(ns);
      if (nsStatus.over && nsStatus.winner === st.turn) sc += 10000;
      else if (nsStatus.check) sc += 5;
    }
    if (sc > bestScore) {
      bestScore = sc;
      best = mv;
    }
  }
  return best;
}

function searchAlphaBeta(gameName, engine, rootSt, maxDepth, maxNodes) {
  const tt = new Map();
  let nodes = 0;
  let aborted = false;

  function negamax(st, depth, alpha, beta, ply) {
    if (nodes >= maxNodes) {
      aborted = true;
      return evaluate(gameName, st, st.turn);
    }
    nodes++;

    const status = engine.getStatus(st);
    if (status.over) {
      if (!status.winner) return 0;
      return status.winner === st.turn ? 50000 - ply : -50000 + ply;
    }
    if (depth <= 0) {
      return evaluate(gameName, st, st.turn);
    }

    const alphaOrig = alpha;
    const key = boardKey(st);
    const entry = tt.get(key);
    let ttMove = null;
    if (entry && entry.depth >= depth) {
      ttMove = entry.best;
      if (entry.flag === 0) return entry.score;
      if (entry.flag === 1) alpha = Math.max(alpha, entry.score);
      else if (entry.flag === 2) beta = Math.min(beta, entry.score);
      if (alpha >= beta) return entry.score;
    } else if (entry) {
      ttMove = entry.best;
    }

    const moves = engine.getLegalMoves(st);
    if (moves.length === 0) return -50000 + ply;

    moves.sort((a, b) => {
      const diff = moveOrderScore(gameName, st, b, ttMove) - moveOrderScore(gameName, st, a, ttMove);
      if (diff !== 0) return diff;
      return a.notation < b.notation ? -1 : a.notation > b.notation ? 1 : 0;
    });

    let bestScore = -1e9;
    let bestMove = moves[0].notation;
    for (const mv of moves) {
      const ns = engine.applyMove(st, mv);
      const val = -negamax(ns, depth - 1, -beta, -alpha, ply + 1);
      if (aborted) return bestScore > -1e8 ? bestScore : evaluate(gameName, st, st.turn);
      if (val > bestScore) {
        bestScore = val;
        bestMove = mv.notation;
      }
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    let flag = 0;
    if (bestScore <= alphaOrig) flag = 2; // UPPERBOUND
    else if (bestScore >= beta) flag = 1; // LOWERBOUND
    if (tt.size < 200000) {
      tt.set(key, { depth, score: bestScore, flag, best: bestMove });
    }
    return bestScore;
  }

  const rootMoves = engine.getLegalMoves(rootSt);
  let bestMove = rootMoves[0];
  let bestScore = -1e9;
  let completedDepth = 0;

  // Iterative deepening (1..maxDepth)
  for (let d = 1; d <= maxDepth; d++) {
    const ttEntry = tt.get(boardKey(rootSt));
    const ttNotation = ttEntry ? ttEntry.best : bestMove?.notation;
    const ordered = [...rootMoves].sort((a, b) => {
      const diff =
        moveOrderScore(gameName, rootSt, b, ttNotation) -
        moveOrderScore(gameName, rootSt, a, ttNotation);
      if (diff !== 0) return diff;
      return a.notation < b.notation ? -1 : a.notation > b.notation ? 1 : 0;
    });

    let iterBest = ordered[0];
    let iterScore = -1e9;
    let alpha = -1e9;
    const beta = 1e9;

    for (const mv of ordered) {
      const ns = engine.applyMove(rootSt, mv);
      const val = -negamax(ns, d - 1, -beta, -alpha, 1);
      if (aborted) break;
      if (val > iterScore) {
        iterScore = val;
        iterBest = mv;
      }
      if (val > alpha) alpha = val;
    }

    if (aborted) break;
    bestMove = iterBest;
    bestScore = iterScore;
    completedDepth = d;
    if (Math.abs(bestScore) >= 49000) break; // Found forced win/mate
  }

  return { move: bestMove, score: bestScore, completedDepth, nodes };
}

function playSingleGame(cfg) {
  const { gameName, seed, policy, maxPlies, tasDepth, maxNodes } = cfg;
  const engine = games[gameName];
  const p1Side = engine.sides[0].id;
  const p1Rng = makeRng((seed ^ 0x13579bdf) >>> 0);
  const p2Rng = makeRng((seed ^ 0x9e3779b9) >>> 0);

  let st = engine.newGame();
  const actions = [];
  const seen = new Map();
  let totalNodes = 0;
  let p1Moves = 0;
  let depthSum = 0;
  let terminationReason = "";

  for (let ply = 0; ply < maxPlies; ply++) {
    const status = engine.getStatus(st);
    if (status.over) {
      terminationReason = status.reason || (status.winner ? "checkmate_or_capture" : "draw");
      break;
    }
    const key = boardKey(st);
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    if (count >= 3) {
      terminationReason = "threefold_repetition";
      break;
    }

    const moves = engine.getLegalMoves(st);
    if (moves.length === 0) {
      terminationReason = "no_legal_moves";
      break;
    }

    let chosen;
    if (st.turn === p1Side) {
      if (policy === "tas") {
        const res = searchAlphaBeta(gameName, engine, st, tasDepth, maxNodes);
        chosen = res.move;
        totalNodes += res.nodes;
        depthSum += res.completedDepth;
      } else {
        chosen = pickGreedy(gameName, engine, st, moves, p1Rng);
      }
      p1Moves++;
    } else {
      chosen = pickGreedy(gameName, engine, st, moves, p2Rng);
    }

    actions.push({ i: ply, side: st.turn, move: chosen.notation });
    st = engine.applyMove(st, chosen);
  }

  const finalStatus = engine.getStatus(st);
  if (!terminationReason) {
    terminationReason = finalStatus.over
      ? finalStatus.reason || "game_over"
      : `max_plies_${maxPlies}`;
  }
  const winner = finalStatus.over ? finalStatus.winner || null : null;
  const vals = pieceValuesFor(gameName);
  const mat = materialBySide(st.board, p1Side, vals);
  const winBonus = winner === p1Side ? 1000 : winner === null ? 0 : -1000;
  const finalScore = winBonus + mat.diff;

  const statePayload = {
    game: gameName,
    board: st.board,
    turn: st.turn,
    winner,
    reason: terminationReason,
    plies: actions.length,
    material: mat,
  };
  const determinismHash = sha256Hex(canonicalJson(statePayload));
  const actionsSha256 = sha256Hex(canonicalJson(actions));

  return {
    actions,
    finalScore,
    framesOrMoves: actions.length,
    determinismHash,
    actionsSha256,
    winner,
    p1Side,
    reason: terminationReason,
    solved: winner === p1Side,
    material: mat,
    p1Moves,
    totalNodes,
    avgDepth: p1Moves > 0 && policy === "tas" ? Number((depthSum / p1Moves).toFixed(2)) : 1,
  };
}

function replayAndVerify(gameName, actions, expectedHash, maxPlies, p1Side) {
  const engine = games[gameName];
  let st = engine.newGame();
  const seen = new Map();
  let terminationReason = "";
  for (let i = 0; i < actions.length; i++) {
    const key = boardKey(st);
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    if (count >= 3) {
      terminationReason = "threefold_repetition";
      break;
    }
    const mv = engine.moveFromNotation(st, actions[i].move);
    if (!mv) throw new Error(`Replay illegal move at ply ${i}: ${actions[i].move} in ${gameName}`);
    if (st.turn !== actions[i].side) {
      throw new Error(`Replay side mismatch at ply ${i}: expected ${actions[i].side}, got ${st.turn}`);
    }
    st = engine.applyMove(st, mv);
  }
  const finalStatus = engine.getStatus(st);
  if (!terminationReason) {
    terminationReason = finalStatus.over
      ? finalStatus.reason || "game_over"
      : `max_plies_${maxPlies}`;
  }
  const winner = finalStatus.over ? finalStatus.winner || null : null;
  const vals = pieceValuesFor(gameName);
  const mat = materialBySide(st.board, p1Side, vals);
  const statePayload = {
    game: gameName,
    board: st.board,
    turn: st.turn,
    winner,
    reason: terminationReason,
    plies: actions.length,
    material: mat,
  };
  const replayHash = sha256Hex(canonicalJson(statePayload));
  if (replayHash !== expectedHash) {
    throw new Error(`Replay hash mismatch in ${gameName}: ${replayHash} !== ${expectedHash}`);
  }
  return replayHash;
}

const SUITE = [
  { gameName: "checkers", maxPlies: 200, tasDepth: 6, maxNodes: 80000 },
  { gameName: "xiangqi", maxPlies: 160, tasDepth: 3, maxNodes: 60000 },
  { gameName: "chess", maxPlies: 160, tasDepth: 3, maxNodes: 60000 },
];
const SEEDS = [42, 99];
const POLICIES = ["baseline", "tas"];

const summary = [];

for (const spec of SUITE) {
  for (const seed of SEEDS) {
    for (const policy of POLICIES) {
      const cfg = { ...spec, seed, policy };
      const t0 = Date.now();
      const r1 = playSingleGame(cfg);
      const r2 = playSingleGame(cfg);
      const elapsedMs = Date.now() - t0;

      if (
        r1.determinismHash !== r2.determinismHash ||
        r1.actionsSha256 !== r2.actionsSha256 ||
        r1.finalScore !== r2.finalScore ||
        r1.framesOrMoves !== r2.framesOrMoves
      ) {
        throw new Error(
          `Double-run mismatch for ${spec.gameName} seed=${seed} policy=${policy}: ` +
            `h=${r1.determinismHash}/${r2.determinismHash} a=${r1.actionsSha256}/${r2.actionsSha256}`,
        );
      }

      replayAndVerify(spec.gameName, r1.actions, r1.determinismHash, spec.maxPlies, r1.p1Side);

      const levelId = `${spec.gameName}_s${seed}_${policy}`;
      const agentId =
        policy === "tas"
          ? `tas_id_alphabeta_d${spec.tasDepth}`
          : "baseline_greedy_1ply";

      const replayDoc = {
        schema_version: "1.0",
        game_id: GAME_ID,
        commit_sha: COMMIT_SHA,
        level_id: levelId,
        rng_seed: seed,
        tick_rate_hz: 0,
        actions: r1.actions,
        final_score: r1.finalScore,
        frames_or_moves: r1.framesOrMoves,
        metric_label: "win_bonus_plus_material_diff (win=+1000, draw=0, loss=-1000, +material)",
        higher_is_better: true,
        determinism_hash: r1.determinismHash,
        agent_id: agentId,
        verified_at: VERIFIED_AT,
        verified_double_run: true,
        notes: `${spec.gameName} (${policy}) vs fixed deterministic 1-ply greedy opponent (mulberry32 seed=${seed}). Double-run & action-replay verified on pro5kvrdma2.`,
        extra: {
          upstream_repo: "tripodxu/board-games",
          license: "MIT",
          game: spec.gameName,
          policy,
          p1_side: r1.p1Side,
          winner: r1.winner,
          solved: r1.solved,
          termination_reason: r1.reason,
          p1_material: r1.material.p1,
          p2_material: r1.material.p2,
          material_diff: r1.material.diff,
          p1_moves: r1.p1Moves,
          total_plies: r1.framesOrMoves,
          search_depth_cap: policy === "tas" ? spec.tasDepth : 1,
          avg_completed_depth: r1.avgDepth,
          nodes_searched: r1.totalNodes,
          actions_sha256: r1.actionsSha256,
          double_run_elapsed_ms: elapsedMs,
          opponent_policy: "greedy_1ply_seeded_mulberry32",
        },
      };

      const outPath = path.join(OUT_DIR, `${GAME_ID}_${levelId}.json`);
      fs.writeFileSync(outPath, JSON.stringify(replayDoc, null, 2) + "\n");

      const row = {
        level_id: levelId,
        game: spec.gameName,
        seed,
        policy,
        winner: r1.winner,
        solved: r1.solved,
        reason: r1.reason,
        plies: r1.framesOrMoves,
        p1_mat: r1.material.p1,
        p2_mat: r1.material.p2,
        mat_diff: r1.material.diff,
        final_score: r1.finalScore,
        avg_depth: r1.avgDepth,
        nodes: r1.totalNodes,
        elapsed_ms: elapsedMs,
        determinism_hash: r1.determinismHash,
        actions_sha256: r1.actionsSha256,
        file: path.basename(outPath),
      };
      summary.push(row);
      console.log(
        `${levelId.padEnd(24)} winner=${String(row.winner).padEnd(4)} plies=${String(row.plies).padStart(3)} ` +
          `score=${String(row.final_score).padStart(5)} mat=${row.p1_mat}-${row.p2_mat} ` +
          `depth=${row.avg_depth} nodes=${row.nodes} ${elapsedMs}ms OK`,
      );
    }
  }
}

fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(`ALL ${summary.length} RUNS DOUBLE-RUN & REPLAY VERIFIED.`);
