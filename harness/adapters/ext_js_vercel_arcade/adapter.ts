import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const UPSTREAM_DIR = process.env.UPSTREAM_DIR ?? '/tmp/open-tas-ext-batch41/vercel-labs__arcade';
const COMMIT_SHA = '1c9ad2958c4148d8e981ea4e21d5665f89eac9e7';
const REPO_NAME = 'vercel-labs/arcade';
const GAME_ID = 'ext_js_vercel_arcade';

const importUpstream = async (rel: string) =>
  import(pathToFileURL(resolve(UPSTREAM_DIR, rel)).href);

const chessMod = await importUpstream('src/rules/chess/index.ts');
const chessEvalMod = await importUpstream('src/rules/chess/eval.ts');
const chessTypesMod = await importUpstream('src/rules/chess/types.ts');
const chessSanMod = await importUpstream('src/rules/chess/san.ts');
const pokerMod = await importUpstream('src/rules/poker/index.ts');
const islandersMod = await importUpstream('src/rules/islanders/index.ts');

const { ChessState } = chessMod;
const { evaluate: evalChessBoard } = chessEvalMod;
const {
  WHITE,
  BLACK,
  EMPTY,
  PAWN,
  KNIGHT,
  BISHOP,
  ROOK,
  QUEEN,
  KING,
  pieceType,
  pieceColor,
  FLAG_CAPTURE,
  FLAG_PROMO,
  FLAG_CASTLE_K,
  FLAG_CASTLE_Q,
} = chessTypesMod;
const { moveToUci } = chessSanMod;

const { HoldemState, evaluate: evalPokerHand, fullDeck } = pokerMod;
const {
  IslandersState,
  RESOURCES,
  TOKEN_DOTS,
  resourceIndex,
  COSTS,
} = islandersMod;

type Rng = () => number;

function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sha256Hex(s: string): string {
  return 'sha256:' + createHash('sha256').update(s).digest('hex');
}

function canonicalJson(v: unknown): string {
  return JSON.stringify(v);
}

// =============================================================================
// 1. CHESS (White = agent, Black = fixed seeded 1-ply greedy opponent)
// =============================================================================
const CHESS_MAT: Record<number, number> = {
  [PAWN]: 100,
  [KNIGHT]: 320,
  [BISHOP]: 330,
  [ROOK]: 500,
  [QUEEN]: 900,
  [KING]: 0,
};

function chessMaterial(board: any): { w: number; b: number } {
  let w = 0;
  let b = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) continue;
    const p = board.squares[sq];
    if (!p) continue;
    const v = CHESS_MAT[pieceType(p)] ?? 0;
    if (pieceColor(p) === WHITE) w += v;
    else b += v;
  }
  return { w, b };
}

function scoreChessMoveOrder(m: any, ttUci: string | null): number {
  const u = moveToUci(m);
  if (ttUci && u === ttUci) return 1000000;
  let s = 0;
  if (m.flags & FLAG_CAPTURE) {
    const victim = m.captured ? CHESS_MAT[pieceType(m.captured)] ?? 100 : 100;
    const attacker = CHESS_MAT[pieceType(m.piece)] ?? 100;
    s += 10000 + victim * 10 - attacker;
  }
  if (m.flags & FLAG_PROMO) s += 9000 + (CHESS_MAT[m.promotion] ?? 0);
  if (m.flags & (FLAG_CASTLE_K | FLAG_CASTLE_Q)) s += 500;
  return s;
}

function pickChessGreedy(state: any, rng: Rng): any {
  const legal = state.legalActions();
  const sign = state.board.turn === WHITE ? 1 : -1;
  let bestScore = -Infinity;
  let bestMove = legal[0];
  for (const m of legal) {
    const child = state.clone();
    child.applyAction(m);
    let score: number;
    if (child.isTerminal()) {
      const r = child.returns()[state.board.turn];
      score = r * 100000;
    } else {
      score = sign * evalChessBoard(child.board);
    }
    const noisy = score + rng() * 6;
    if (noisy > bestScore) {
      bestScore = noisy;
      bestMove = m;
    }
  }
  return bestMove;
}

interface ChessSearchStats {
  nodes: number;
  maxNodes: number;
  aborted: boolean;
  tt: Map<string, { depth: number; flag: 0 | 1 | 2; score: number; bestUci: string | null }>;
}

const MATE_SCORE = 50000;

function chessNegamax(state: any, depth: number, alpha: number, beta: number, ply: number, stats: ChessSearchStats): number {
  stats.nodes++;
  if (stats.nodes >= stats.maxNodes) {
    stats.aborted = true;
    return 0;
  }
  if (state.isTerminal()) {
    const ret = state.returns()[state.board.turn];
    if (ret === 0) return 0;
    return ret > 0 ? MATE_SCORE - ply : -MATE_SCORE + ply;
  }
  if (depth <= 0) {
    const sign = state.board.turn === WHITE ? 1 : -1;
    return sign * evalChessBoard(state.board);
  }

  const key = state.board.key();
  const origAlpha = alpha;
  const hit = stats.tt.get(key);
  let ttUci: string | null = null;
  if (hit) {
    ttUci = hit.bestUci;
    if (hit.depth >= depth) {
      if (hit.flag === 0) return hit.score;
      if (hit.flag === 1 && hit.score >= beta) return hit.score;
      if (hit.flag === 2 && hit.score <= alpha) return hit.score;
    }
  }

  const legal = state.legalActions().slice();
  legal.sort((a: any, b: any) => scoreChessMoveOrder(b, ttUci) - scoreChessMoveOrder(a, ttUci));

  let bestScore = -Infinity;
  let bestUci: string | null = null;

  for (const m of legal) {
    const child = state.clone();
    child.applyAction(m);
    const val = -chessNegamax(child, depth - 1, -beta, -alpha, ply + 1, stats);
    if (stats.aborted) return 0;
    if (val > bestScore) {
      bestScore = val;
      bestUci = moveToUci(m);
    }
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }

  let flag: 0 | 1 | 2 = 0;
  if (bestScore <= origAlpha) flag = 2;
  else if (bestScore >= beta) flag = 1;
  if (stats.tt.size < 100000) {
    stats.tt.set(key, { depth, flag, score: bestScore, bestUci });
  }
  return bestScore;
}

function pickChessTas(
  state: any,
  depthCap: number,
  maxNodes: number,
): { move: any; nodes: number; completedDepth: number } {
  const legal = state.legalActions().slice();
  if (legal.length === 1) return { move: legal[0], nodes: 1, completedDepth: 1 };

  const stats: ChessSearchStats = { nodes: 0, maxNodes, aborted: false, tt: new Map() };
  let bestMove = legal[0];
  let completedDepth = 0;

  for (let d = 1; d <= depthCap; d++) {
    const rootTt = stats.tt.get(state.board.key())?.bestUci ?? null;
    legal.sort((a: any, b: any) => scoreChessMoveOrder(b, rootTt) - scoreChessMoveOrder(a, rootTt));
    let iterBest = legal[0];
    let iterBestVal = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;
    for (const m of legal) {
      const child = state.clone();
      child.applyAction(m);
      const val = -chessNegamax(child, d - 1, -beta, -alpha, 1, stats);
      if (stats.aborted) break;
      if (val > iterBestVal) {
        iterBestVal = val;
        iterBest = m;
      }
      if (val > alpha) alpha = val;
    }
    if (stats.aborted) break;
    bestMove = iterBest;
    completedDepth = d;
    if (iterBestVal >= MATE_SCORE - 50) break;
  }
  return { move: bestMove, nodes: stats.nodes, completedDepth };
}

function runChessOnce(seed: number, policy: 'baseline' | 'tas') {
  const state = new ChessState();
  const p1Rng = mulberry32(seed);
  const oppRng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const actions: Array<{ i: number; side: string; move: string }> = [];
  const maxPlies = 160;
  let totalNodes = 0;
  let p1Moves = 0;
  let depthSum = 0;
  const depthCap = 3;

  while (!state.isTerminal() && actions.length < maxPlies) {
    const turn = state.board.turn;
    const side = turn === WHITE ? 'w' : 'b';
    let move: any;
    if (turn === WHITE) {
      if (policy === 'baseline') {
        move = pickChessGreedy(state, p1Rng);
      } else {
        const res = pickChessTas(state, depthCap, 90000);
        move = res.move;
        totalNodes += res.nodes;
        depthSum += res.completedDepth;
      }
      p1Moves++;
    } else {
      move = pickChessGreedy(state, oppRng);
    }
    const uci = moveToUci(move);
    state.applyAction(move);
    actions.push({ i: actions.length, side, move: uci });
  }

  // Action-replay verification from scratch
  const replay = new ChessState();
  for (const act of actions) {
    const parsed = replay.actionFromString(act.move);
    if (!parsed) throw new Error(`Chess replay failed at ply ${act.i}: ${act.move}`);
    replay.applyAction(parsed);
  }
  if (replay.fen() !== state.fen()) {
    throw new Error(`Chess replay FEN mismatch: ${replay.fen()} vs ${state.fen()}`);
  }

  const mat = chessMaterial(state.board);
  const materialDiff = mat.w - mat.b;
  const outcomeObj = state.result();
  const winner = outcomeObj?.winner === WHITE ? 'w' : outcomeObj?.winner === BLACK ? 'b' : 'draw';
  const reason = outcomeObj ? outcomeObj.reason : 'max_plies';
  const winBonus = winner === 'w' ? 1000 : winner === 'b' ? -1000 : 0;
  const finalScore = winBonus + materialDiff;
  const solved = winner === 'w';

  const actionsSha = sha256Hex(canonicalJson(actions));
  const detPayload = {
    game: 'chess',
    seed,
    policy,
    final_fen: state.fen(),
    final_score: finalScore,
    frames_or_moves: actions.length,
    winner,
    reason,
    actions_sha256: actionsSha,
  };
  const detHash = sha256Hex(canonicalJson(detPayload));

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `chess_s${seed}_${policy}`,
    rng_seed: seed,
    tick_rate_hz: 0,
    actions,
    final_score: finalScore,
    frames_or_moves: actions.length,
    metric_label: 'win_bonus_plus_material_diff (win=+1000, draw=0, loss=-1000, +material)',
    higher_is_better: true,
    determinism_hash: detHash,
    agent_id: policy === 'baseline' ? 'baseline_greedy_1ply' : 'tas_id_alphabeta_d3',
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `chess (${policy}) vs fixed deterministic 1-ply greedy opponent (mulberry32 seed=${seed}). Headless src/rules/chess/ on pro5kvrdma2.`,
    extra: {
      upstream_repo: REPO_NAME,
      license: 'MIT',
      game: 'chess',
      policy,
      p1_side: 'w',
      winner,
      solved,
      termination_reason: reason,
      p1_material: mat.w,
      p2_material: mat.b,
      material_diff: materialDiff,
      p1_moves: p1Moves,
      total_plies: actions.length,
      search_depth_cap: policy === 'tas' ? depthCap : 1,
      avg_completed_depth: policy === 'tas' ? Number((depthSum / Math.max(1, p1Moves)).toFixed(2)) : 1,
      nodes_searched: policy === 'tas' ? totalNodes : p1Moves,
      actions_sha256: actionsSha,
      opponent_policy: 'greedy_1ply_seeded_mulberry32',
    },
  };
}

// =============================================================================
// 2. POKER — Heads-Up No-Limit Hold'em (20 hands, 1000 starting chips, SB=10, BB=20)
// =============================================================================
function cardKey(c: { rank: number; suit: number }): number {
  return c.suit * 13 + c.rank;
}

function estimateHoldemEquity(hole: readonly any[], board: readonly any[], rng: Rng, rollouts = 48): number {
  if (hole.length < 2) return 0;
  const known = new Set<number>();
  for (const c of hole) known.add(cardKey(c));
  for (const c of board) known.add(cardKey(c));
  const unseen = fullDeck().filter((c: any) => !known.has(cardKey(c)));
  const needBoard = 5 - board.length;
  let wins = 0;

  for (let r = 0; r < rollouts; r++) {
    // Partial Fisher-Yates for 2 opponent cards + needBoard community cards
    const drawCount = 2 + needBoard;
    for (let i = 0; i < drawCount; i++) {
      const j = i + Math.floor(rng() * (unseen.length - i));
      const tmp = unseen[i];
      unseen[i] = unseen[j];
      unseen[j] = tmp;
    }
    const oppHole = [unseen[0], unseen[1]];
    const fullBoard = board.slice();
    for (let i = 0; i < needBoard; i++) fullBoard.push(unseen[2 + i]);

    const myVal = evalPokerHand([...hole, ...fullBoard]);
    const oppVal = evalPokerHand([...oppHole, ...fullBoard]);
    if (myVal.value > oppVal.value) wins += 1;
    else if (myVal.value === oppVal.value) wins += 0.5;
  }
  return wins / rollouts;
}

function preflopStrength(hole: readonly any[]): number {
  if (hole.length < 2) return 0.3;
  const r1 = Math.max(hole[0].rank, hole[1].rank);
  const r2 = Math.min(hole[0].rank, hole[1].rank);
  const suited = hole[0].suit === hole[1].suit;
  if (r1 === r2) return Math.min(0.85, 0.50 + r1 * 0.025);
  let s = 0.28 + (r1 - 2) * 0.022 + (r2 - 2) * 0.012;
  if (suited) s += 0.045;
  if (r1 - r2 === 1) s += 0.03;
  else if (r1 - r2 === 2) s += 0.015;
  return Math.max(0.22, Math.min(0.72, s));
}

function pickPokerAction(
  state: any,
  seat: number,
  mode: 'baseline' | 'opponent' | 'tas',
  rng: Rng,
): any {
  const legal: any[] = state.legalActions();
  const hasType = (t: string) => legal.find((a) => a.type === t);
  const toCall = state.toCall(seat);
  const pot = state.potTotal();
  const bb = state.bigBlind();
  const hole = state.holeOf(seat);
  const board = state.boardCards();
  const minRaise = state.minRaiseTo(seat);
  const maxRaise = state.maxRaiseTo(seat);
  const canRaise = Boolean(hasType('raise')) && minRaise <= maxRaise;
  const canBet = Boolean(hasType('bet')) && bb <= maxRaise;

  if (mode === 'baseline') {
    // Passive caller: checks freely, calls small bets up to 2 BB, folds big bets with weak hands.
    if (toCall === 0) return hasType('check') ?? legal[0];
    if (toCall <= bb * 2) return hasType('call') ?? legal[0];
    const hv = evalPokerHand([...hole, ...board]);
    if (hv.category >= 1 || preflopStrength(hole) >= 0.55) {
      return hasType('call') ?? legal[0];
    }
    return hasType('fold') ?? hasType('call') ?? legal[0];
  }

  if (mode === 'opponent') {
    // Fixed deterministic tight-passive opponent (no Monte Carlo rollouts).
    const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
    const strength = board.length === 0 ? preflopStrength(hole) : Math.min(0.95, 0.32 + evalPokerHand([...hole, ...board]).category * 0.14);
    if (toCall === 0) {
      if (strength >= 0.65 && canBet && rng() < 0.45) {
        return { type: 'bet', amount: Math.min(maxRaise, Math.max(bb, Math.round(pot * 0.5))) };
      }
      return hasType('check') ?? legal[0];
    }
    if (strength + 0.05 >= potOdds) {
      if (strength >= 0.80 && canRaise && rng() < 0.35) {
        return { type: 'raise', to: Math.min(maxRaise, Math.max(minRaise, state.currentBetAmount() + bb * 2)) };
      }
      return hasType('call') ?? legal[0];
    }
    if (toCall <= bb && rng() < 0.30) return hasType('call') ?? legal[0];
    return hasType('fold') ?? legal[0];
  }

  // TAS: Monte Carlo equity + pot-odds EV optimization with value sizing & semi-bluffs
  const eq = board.length === 0
    ? estimateHoldemEquity(hole, board, rng, 56)
    : estimateHoldemEquity(hole, board, rng, 64);
  const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
  const street = state.street();

  if (toCall === 0) {
    if (eq >= 0.68 && canBet) {
      const size = Math.min(maxRaise, Math.max(bb, Math.round(pot * (eq >= 0.80 ? 0.78 : 0.55))));
      return { type: 'bet', amount: size };
    }
    if (eq >= 0.56 && street >= 1 && canBet && rng() < 0.55) {
      const size = Math.min(maxRaise, Math.max(bb, Math.round(pot * 0.40)));
      return { type: 'bet', amount: size };
    }
    // Occasional bluff in position / late street
    if (eq < 0.38 && street >= 2 && canBet && rng() < 0.14) {
      const size = Math.min(maxRaise, Math.max(bb, Math.round(pot * 0.45)));
      return { type: 'bet', amount: size };
    }
    return hasType('check') ?? legal[0];
  }

  // Facing a bet/raise
  if (eq >= 0.76 && canRaise) {
    const raiseTo = Math.min(maxRaise, Math.max(minRaise, state.currentBetAmount() + Math.max(bb * 2, Math.round(pot * 0.75))));
    return { type: 'raise', to: raiseTo };
  }
  if (eq >= potOdds + 0.02) {
    if (eq >= 0.65 && canRaise && toCall <= pot * 0.6) {
      const raiseTo = Math.min(maxRaise, Math.max(minRaise, state.currentBetAmount() + Math.max(bb * 2, Math.round(pot * 0.5))));
      return { type: 'raise', to: raiseTo };
    }
    return hasType('call') ?? legal[0];
  }
  if (toCall <= bb && eq >= 0.34) return hasType('call') ?? legal[0];
  return hasType('fold') ?? legal[0];
}

function runPokerOnce(seed: number, policy: 'baseline' | 'tas') {
  const numHands = 20;
  const startStack = 1000;
  const sb = 10;
  const bb = 20;
  let stacks = [startStack, startStack];
  const actions: Array<{ i: number; hand: number; seat: number; move: string }> = [];
  let handsWon = 0;
  let handsPlayed = 0;

  for (let h = 0; h < numHands; h++) {
    if (stacks[0] <= 0 || stacks[1] <= 0) break;
    const deckRng = mulberry32((Math.imul(seed, 10007) + Math.imul(h + 1, 977)) >>> 0);
    const button = h % 2;
    const state = new HoldemState({ stacks, button, smallBlind: sb, bigBlind: bb, rng: deckRng });
    const p0Rng = mulberry32((seed ^ Math.imul(h + 1, 0x27d4eb2d)) >>> 0);
    const p1Rng = mulberry32((seed ^ 0x51f15e ^ Math.imul(h + 1, 0x165667b1)) >>> 0);
    const handMoves: Array<{ i: number; hand: number; seat: number; move: string }> = [];

    while (!state.isTerminal()) {
      const seat = state.currentPlayer();
      const act = seat === 0
        ? pickPokerAction(state, 0, policy, p0Rng)
        : pickPokerAction(state, 1, 'opponent', p1Rng);
      const actStr = state.actionToString(act);
      state.applyAction(act);
      handMoves.push({ i: actions.length + handMoves.length, hand: h, seat, move: actStr });
    }

    // Verify action replay of this hand
    const replayDeckRng = mulberry32((Math.imul(seed, 10007) + Math.imul(h + 1, 977)) >>> 0);
    const replay = new HoldemState({ stacks, button, smallBlind: sb, bigBlind: bb, rng: replayDeckRng });
    for (const m of handMoves) {
      const parsed = replay.actionFromString(m.move);
      if (!parsed) throw new Error(`Poker replay failed hand ${h} act ${m.i}: ${m.move}`);
      replay.applyAction(parsed);
    }
    const r0 = replay.returns()[0];
    const d0 = state.returns()[0];
    if (r0 !== d0) throw new Error(`Poker replay mismatch hand ${h}: ${r0} vs ${d0}`);

    if (d0 > 0) handsWon++;
    stacks = [stacks[0] + state.returns()[0], stacks[1] + state.returns()[1]];
    actions.push(...handMoves);
    handsPlayed++;
  }

  const netChips = stacks[0] - startStack;
  const solved = netChips > 0;
  const actionsSha = sha256Hex(canonicalJson(actions));
  const detPayload = {
    game: 'poker',
    seed,
    policy,
    hands_played: handsPlayed,
    final_stacks: stacks,
    net_chips: netChips,
    hands_won: handsWon,
    actions_sha256: actionsSha,
  };
  const detHash = sha256Hex(canonicalJson(detPayload));

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `poker_s${seed}_${policy}`,
    rng_seed: seed,
    tick_rate_hz: 0,
    actions,
    final_score: netChips,
    frames_or_moves: actions.length,
    metric_label: 'net_chip_delta (20-hand heads-up NL Hold\'em, 1000 start, 10/20 blinds)',
    higher_is_better: true,
    determinism_hash: detHash,
    agent_id: policy === 'baseline' ? 'baseline_passive_caller' : 'tas_mc_equity_ev',
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `poker (${policy}) heads-up 20-hand match vs fixed deterministic tight-passive opponent (seed=${seed}). Headless src/rules/poker/ on pro5kvrdma2.`,
    extra: {
      upstream_repo: REPO_NAME,
      license: 'MIT',
      game: 'poker',
      policy,
      hands_played: handsPlayed,
      hands_won: handsWon,
      p0_final_stack: stacks[0],
      p1_final_stack: stacks[1],
      net_chip_delta: netChips,
      solved,
      actions_sha256: actionsSha,
      opponent_policy: 'tight_passive_seeded_mulberry32',
    },
  };
}

// =============================================================================
// 3. ISLANDERS (3-player Catan-like, P0 = agent vs P1/P2 fixed seeded opponents)
// =============================================================================
function scoreIslandersSettlement(opt: any): number {
  let s = (opt.totalPips ?? 0) * 10;
  const resSet = new Set<string>();
  const yields = opt.yields ?? opt.resources ?? [];
  for (const r of yields) {
    if (typeof r === 'string') resSet.add(r);
    else if (r?.resource) resSet.add(r.resource);
  }
  s += resSet.size * 12;
  if (opt.port) s += 8;
  return s;
}

function pickIslandersAction(
  state: any,
  seat: number,
  mode: 'baseline' | 'opponent' | 'tas',
  rng: Rng,
): any {
  const prompt = state.currentPrompt();
  const legal: any[] = state.legalActions();
  if (legal.length === 0) throw new Error(`Islanders: no legal actions for prompt ${prompt.kind}`);
  if (legal.length === 1) return legal[0];

  if (mode === 'opponent' || mode === 'baseline') {
    if (prompt.kind === 'roll') return legal[0];
    if (prompt.kind === 'initialSettlement' || prompt.kind === 'initialRoad') {
      return legal[Math.floor(rng() * legal.length)];
    }
    if (prompt.kind === 'discard') {
      return legal[Math.floor(rng() * legal.length)];
    }
    if (prompt.kind === 'moveRobber') {
      return legal[Math.floor(rng() * legal.length)];
    }
    // Prefer building actions in fixed order for baseline; random for opponent
    if (mode === 'baseline') {
      const city = legal.find((a) => a.type === 'buildCity');
      if (city) return city;
      const settle = legal.find((a) => a.type === 'buildSettlement');
      if (settle) return settle;
      const road = legal.find((a) => a.type === 'buildRoad');
      if (road) return road;
      const dev = legal.find((a) => a.type === 'buyDevCard');
      if (dev) return dev;
      return legal.find((a) => a.type === 'endTurn') ?? legal[0];
    }
    const builds = legal.filter((a) =>
      a.type === 'buildCity' || a.type === 'buildSettlement' || a.type === 'buildRoad' || a.type === 'buyDevCard',
    );
    if (builds.length > 0 && rng() < 0.75) return builds[Math.floor(rng() * builds.length)];
    return legal.find((a) => a.type === 'endTurn') ?? legal[Math.floor(rng() * legal.length)];
  }

  // TAS policy: pip-EV placement, city/settlement priority, dev cards, smart robber, maritime trades
  if (prompt.kind === 'roll') return legal[0];

  if (prompt.kind === 'initialSettlement') {
    const opts = state.initialSettlementOptions();
    let bestOpt = opts[0];
    let bestScore = -Infinity;
    for (const o of opts) {
      const sc = scoreIslandersSettlement(o) + rng() * 0.01;
      if (sc > bestScore) {
        bestScore = sc;
        bestOpt = o;
      }
    }
    return legal.find((a) => a.type === 'initialSettlement' && a.node === bestOpt.node) ?? legal[0];
  }

  if (prompt.kind === 'initialRoad') {
    const opts = state.initialRoadOptions();
    // Pick road connecting toward highest-pip area if available
    const best = opts[0];
    if (best) {
      const found = legal.find((a) => a.type === 'initialRoad' && a.edge === best.edge);
      if (found) return found;
    }
    return legal[0];
  }

  if (prompt.kind === 'moveRobber') {
    const board = state.boardSetup();
    const myVp = state.victoryPoints(seat, true);
    let bestAct = legal[0];
    let bestScore = -Infinity;
    for (const a of legal) {
      if (a.type !== 'moveRobber') continue;
      let sc = 0;
      const hex = board.hexes?.[a.hex];
      const dots = hex?.number ? TOKEN_DOTS[hex.number] ?? 0 : 0;
      if (a.victim !== null && a.victim !== seat) {
        const vicVp = state.victoryPoints(a.victim, false);
        sc += 20 + vicVp * 5 + dots * 2;
        if (vicVp >= myVp) sc += 10;
      } else {
        sc += dots * 0.5;
      }
      sc += rng() * 0.01;
      if (sc > bestScore) {
        bestScore = sc;
        bestAct = a;
      }
    }
    return bestAct;
  }

  if (prompt.kind === 'discard') {
    // Discard whatever leaves the best balance toward city (ore/grain) or settlement
    let bestAct = legal[0];
    let bestScore = -Infinity;
    const hand = state.handOf(seat);
    for (const a of legal) {
      if (a.type !== 'discard') continue;
      const after = hand.slice();
      for (const r of a.resources) after[resourceIndex(r)]--;
      const sc =
        after[resourceIndex('ore')] * 2.2 +
        after[resourceIndex('grain')] * 2.2 +
        after[resourceIndex('brick')] * 1.5 +
        after[resourceIndex('lumber')] * 1.5 +
        after[resourceIndex('wool')] * 1.2;
      if (sc > bestScore) {
        bestScore = sc;
        bestAct = a;
      }
    }
    return bestAct;
  }

  // playTurn priority:
  const city = legal.find((a) => a.type === 'buildCity');
  if (city) return city;

  const settle = legal.find((a) => a.type === 'buildSettlement');
  if (settle) return settle;

  const knight = legal.find((a) => a.type === 'playKnight');
  if (knight) return knight;

  const yop = legal.find((a) => a.type === 'playYearOfPlenty');
  if (yop) return yop;

  const rb = legal.find((a) => a.type === 'playRoadBuilding');
  if (rb) return rb;

  const mono = legal.find((a) => a.type === 'playMonopoly');
  if (mono) return mono;

  const dev = legal.find((a) => a.type === 'buyDevCard');
  if (dev) return dev;

  const road = legal.find((a) => a.type === 'buildRoad');
  if (road && state.roadLength(seat) < 7) return road;

  // Smart maritime trade: only trade surplus (>= 4 or rate) for a resource we lack for city/settlement
  const hand = state.handOf(seat);
  const trades = legal.filter((a) => a.type === 'maritimeTrade');
  if (trades.length > 0) {
    const needOre = hand[resourceIndex('ore')] < 3 && hand[resourceIndex('grain')] >= 2;
    const needGrain = hand[resourceIndex('grain')] < 2 && hand[resourceIndex('ore')] >= 3;
    const want = needOre ? 'ore' : needGrain ? 'grain' : null;
    if (want) {
      const good = trades.find((a) => a.get === want && a.give !== want && hand[resourceIndex(a.give)] >= (a.rate ?? 4));
      if (good) return good;
    }
    // Or trade huge surplus (5+) down to avoid discarding on 7
    const total = hand.reduce((acc: number, x: number) => acc + x, 0);
    if (total >= 7) {
      const dump = trades.find((a) => hand[resourceIndex(a.give)] >= 4);
      if (dump) return dump;
    }
  }

  return legal.find((a) => a.type === 'endTurn') ?? legal[0];
}

function runIslandersOnce(seed: number, policy: 'baseline' | 'tas') {
  const boardRng = mulberry32((seed ^ 0x13579bdf) >>> 0);
  const state = new IslandersState({ numPlayers: 3, rng: boardRng, domesticTrade: false });
  const rngs: Rng[] = [
    mulberry32(seed),
    mulberry32((seed ^ 0x9e3779b9) >>> 0),
    mulberry32((seed ^ 0x85ebca6b) >>> 0),
  ];
  const actions: Array<{ i: number; seat: number; move: string }> = [];
  const maxActions = 400;

  while (!state.isTerminal() && actions.length < maxActions) {
    const seat = state.currentPlayer();
    const act = seat === 0
      ? pickIslandersAction(state, 0, policy, rngs[0])
      : pickIslandersAction(state, seat, 'opponent', rngs[seat]);
    const actStr = state.actionToString(act);
    state.applyAction(act);
    actions.push({ i: actions.length, seat, move: actStr });
  }

  const vps = [0, 1, 2].map((s) => state.victoryPoints(s, true));
  const winner = state.winner();
  const oppMaxVp = Math.max(vps[1], vps[2]);
  const winBonus = winner === 0 ? 100 : 0;
  const finalScore = winBonus + vps[0] * 10 - oppMaxVp;
  const solved = winner === 0;

  const actionsSha = sha256Hex(canonicalJson(actions));
  const detPayload = {
    game: 'islanders',
    seed,
    policy,
    vps,
    winner,
    final_score: finalScore,
    frames_or_moves: actions.length,
    actions_sha256: actionsSha,
  };
  const detHash = sha256Hex(canonicalJson(detPayload));

  return {
    schema_version: '1.0',
    game_id: GAME_ID,
    commit_sha: COMMIT_SHA,
    level_id: `islanders_s${seed}_${policy}`,
    rng_seed: seed,
    tick_rate_hz: 0,
    actions,
    final_score: finalScore,
    frames_or_moves: actions.length,
    metric_label: 'vp_score (win=+100, +10*p0_vp - max_opp_vp)',
    higher_is_better: true,
    determinism_hash: detHash,
    agent_id: policy === 'baseline' ? 'baseline_seeded_builder' : 'tas_pip_ev_builder',
    verified_at: new Date().toISOString(),
    verified_double_run: true,
    notes: `islanders 3p (${policy}) vs 2 fixed deterministic opponents (seed=${seed}). Headless src/rules/islanders/ on pro5kvrdma2.`,
    extra: {
      upstream_repo: REPO_NAME,
      license: 'MIT',
      game: 'islanders',
      policy,
      winner,
      p0_vp: vps[0],
      p1_vp: vps[1],
      p2_vp: vps[2],
      opp_max_vp: oppMaxVp,
      solved,
      terminal: state.isTerminal(),
      p0_road_length: state.roadLength(0),
      p0_knights: state.playedKnightCount(0),
      actions_sha256: actionsSha,
      opponent_policy: 'basic_seeded_builder_mulberry32',
    },
  };
}

// =============================================================================
// DOUBLE-RUN VERIFICATION & MAIN DRIVER
// =============================================================================
function verifyDoubleRun(label: string, fn: () => any) {
  const t0 = Date.now();
  const r1 = fn();
  const r2 = fn();
  const elapsedMs = Date.now() - t0;
  if (r1.determinism_hash !== r2.determinism_hash) {
    throw new Error(`DETERMINISM FAIL [${label}]: ${r1.determinism_hash} != ${r2.determinism_hash}`);
  }
  if (r1.extra.actions_sha256 !== r2.extra.actions_sha256) {
    throw new Error(`ACTIONS SHA FAIL [${label}]`);
  }
  if (r1.final_score !== r2.final_score || r1.frames_or_moves !== r2.frames_or_moves) {
    throw new Error(`SCORE/LEN FAIL [${label}]`);
  }
  r1.extra.double_run_elapsed_ms = elapsedMs;
  r1.verified_double_run = true;
  return r1;
}

const outDir = process.argv[2] ?? '/tmp/open-tas-vercel-arcade-work/runs';
mkdirSync(outDir, { recursive: true });

const seeds = [42, 99];
const policies: Array<'baseline' | 'tas'> = ['baseline', 'tas'];
const summary: any[] = [];

for (const seed of seeds) {
  for (const policy of policies) {
    for (const game of ['chess', 'poker', 'islanders'] as const) {
      const label = `${game}_s${seed}_${policy}`;
      const run = verifyDoubleRun(label, () => {
        if (game === 'chess') return runChessOnce(seed, policy);
        if (game === 'poker') return runPokerOnce(seed, policy);
        return runIslandersOnce(seed, policy);
      });
      const outPath = resolve(outDir, `${GAME_ID}_${label}.json`);
      writeFileSync(outPath, JSON.stringify(run, null, 2) + '\n', 'utf8');
      console.log(
        `OK ${label}: score=${run.final_score} moves=${run.frames_or_moves} solved=${run.extra.solved} hash=${run.determinism_hash.slice(0, 18)}... (${run.extra.double_run_elapsed_ms}ms)`,
      );
      summary.push({
        game,
        seed,
        policy,
        level_id: run.level_id,
        final_score: run.final_score,
        frames_or_moves: run.frames_or_moves,
        solved: run.extra.solved,
        determinism_hash: run.determinism_hash,
        actions_sha256: run.extra.actions_sha256,
        verified_double_run: run.verified_double_run,
        double_run_elapsed_ms: run.extra.double_run_elapsed_ms,
        extra: run.extra,
      });
    }
  }
}

writeFileSync(resolve(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8');
console.log(`DONE: ${summary.length} double-run verified replays written to ${outDir}`);
