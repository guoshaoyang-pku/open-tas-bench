/**
 * Headless deterministic wrapper & evaluation/search utilities for na2hiro/Shogi.js.
 * Upstream core lives unmodified (TS-stripped to pure ESM) under ./vendor/.
 */
import { Shogi, Color, Piece } from "./vendor/shogi.mjs";
import { getMoveDefinitions } from "./vendor/moveDefinitions.mjs";

export { Shogi, Color, Piece };

export const MATE_SCORE = 100000;
export const KIND_ORDER = [
  "FU", "KY", "KE", "GI", "KI", "KA", "HI", "OU",
  "TO", "NY", "NK", "NG", "UM", "RY",
];
export const HAND_KINDS = ["FU", "KY", "KE", "GI", "KI", "KA", "HI"];
export const KIND_INDEX = Object.fromEntries(KIND_ORDER.map((k, i) => [k, i]));
export const HAND_INDEX = Object.fromEntries(HAND_KINDS.map((k, i) => [k, i]));

export const PIECE_VALUE = {
  FU: 100,
  KY: 430,
  KE: 450,
  GI: 640,
  KI: 690,
  KA: 900,
  HI: 1040,
  OU: 15000,
  TO: 680,
  NY: 630,
  NK: 650,
  NG: 670,
  UM: 1200,
  RY: 1380,
};

// Hand pieces are slightly more valuable than identical board pieces (drop flexibility)
export const HAND_VALUE = {
  FU: 115,
  KY: 460,
  KE: 480,
  GI: 670,
  KI: 720,
  KA: 980,
  HI: 1140,
};

const SFEN_MAP = {
  FU: "P", KY: "L", KE: "N", GI: "S", KI: "G", KA: "B", HI: "R", OU: "K",
};

const RANK_CHARS = "abcdefghi";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0);
  };
}

export function createZobrist(seed = 0x54061a2b) {
  const rng = mulberry32(seed);
  const rand64 = () => (BigInt(rng()) << 32n) | BigInt(rng());
  // board[color][kindIdx][squareIdx 0..80]
  const board = [0, 1].map(() =>
    KIND_ORDER.map(() => Array.from({ length: 81 }, rand64))
  );
  // hand[color][handKindIdx][count 0..18]
  const hand = [0, 1].map(() =>
    HAND_KINDS.map(() => Array.from({ length: 19 }, rand64))
  );
  const side = rand64();
  return { board, hand, side };
}

export const DEFAULT_ZOBRIST = createZobrist(0x54061a2b);

export function hashPosition(shogi, zobrist = DEFAULT_ZOBRIST) {
  let h = shogi.turn === Color.White ? zobrist.side : 0n;
  for (let x = 0; x < 9; x++) {
    for (let y = 0; y < 9; y++) {
      const p = shogi.board[x][y];
      if (p) {
        h ^= zobrist.board[p.color][KIND_INDEX[p.kind]][x * 9 + y];
      }
    }
  }
  for (let c = 0; c < 2; c++) {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    const hArr = shogi.hands[c];
    for (let i = 0; i < hArr.length; i++) {
      counts[HAND_INDEX[hArr[i].kind]]++;
    }
    for (let k = 0; k < 7; k++) {
      if (counts[k] > 0) {
        h ^= zobrist.hand[c][k][Math.min(counts[k], 18)];
      }
    }
  }
  return h;
}

export function findKing(shogi, color) {
  for (let x = 0; x < 9; x++) {
    for (let y = 0; y < 9; y++) {
      const p = shogi.board[x][y];
      if (p && p.color === color && p.kind === "OU") {
        return { x: x + 1, y: y + 1 };
      }
    }
  }
  return null;
}

export function isSquareAttacked(shogi, tx, ty, attackerColor) {
  const unit = attackerColor === Color.Black ? 1 : -1;
  for (let x = 0; x < 9; x++) {
    for (let y = 0; y < 9; y++) {
      const p = shogi.board[x][y];
      if (!p || p.color !== attackerColor) continue;
      const fx = x + 1;
      const fy = y + 1;
      const def = getMoveDefinitions(p.kind);
      if (def.just) {
        for (let i = 0; i < def.just.length; i++) {
          const d = def.just[i];
          if (fx + d[0] * unit === tx && fy + d[1] * unit === ty) return true;
        }
      }
      if (def.fly) {
        for (let i = 0; i < def.fly.length; i++) {
          const d = def.fly[i];
          const dx = d[0] * unit;
          const dy = d[1] * unit;
          let cx = fx + dx;
          let cy = fy + dy;
          while (cx >= 1 && cx <= 9 && cy >= 1 && cy <= 9) {
            if (cx === tx && cy === ty) return true;
            if (shogi.board[cx - 1][cy - 1] !== null) break;
            cx += dx;
            cy += dy;
          }
        }
      }
    }
  }
  return false;
}

export function isKingInCheck(shogi, color) {
  const king = findKing(shogi, color);
  if (!king) return true;
  return isSquareAttacked(shogi, king.x, king.y, Piece.oppositeColor(color));
}

function isInPromotionZone(y, color) {
  return color === Color.Black ? y <= 3 : y >= 7;
}

function mustPromote(kind, toy, color) {
  if (kind === "FU" || kind === "KY") {
    return color === Color.Black ? toy === 1 : toy === 9;
  }
  if (kind === "KE") {
    return color === Color.Black ? toy <= 2 : toy >= 8;
  }
  return false;
}

export function moveToUsi(m) {
  if (m.drop) {
    return `${SFEN_MAP[m.kind]}*${m.to.x}${RANK_CHARS[m.to.y - 1]}`;
  }
  return `${m.from.x}${RANK_CHARS[m.from.y - 1]}${m.to.x}${RANK_CHARS[m.to.y - 1]}${m.promote ? "+" : ""}`;
}

export function applyMove(shogi, m) {
  if (m.drop) {
    shogi.drop(m.to.x, m.to.y, m.kind, shogi.turn);
    return { drop: true, to: m.to };
  }
  const srcPiece = shogi.get(m.from.x, m.from.y);
  const dstPiece = shogi.get(m.to.x, m.to.y);
  const origKind = srcPiece.kind;
  const captureKind = dstPiece ? dstPiece.kind : undefined;
  const promotedFlag = Boolean(m.promote || (!Piece.isPromoted(origKind) && mustPromote(origKind, m.to.y, srcPiece.color)));
  shogi.move(m.from.x, m.from.y, m.to.x, m.to.y, m.promote);
  return {
    drop: false,
    from: m.from,
    to: m.to,
    promote: promotedFlag && Piece.canPromote(origKind),
    capture: captureKind,
  };
}

export function undoMove(shogi, undo) {
  if (undo.drop) {
    shogi.undrop(undo.to.x, undo.to.y);
  } else {
    shogi.unmove(undo.from.x, undo.from.y, undo.to.x, undo.to.y, undo.promote, undo.capture);
  }
}

/**
 * Check if opponent has any legal reply (used for checkmate & uchifuzume detection).
 * Fast-exits on the first legal move found.
 */
export function hasAnyLegalMove(shogi) {
  const color = shogi.turn;
  for (let x = 1; x <= 9; x++) {
    for (let y = 1; y <= 9; y++) {
      const p = shogi.get(x, y);
      if (!p || p.color !== color) continue;
      const moves = shogi.getMovesFrom(x, y);
      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i];
        const m = {
          drop: false,
          from: { x, y },
          to: mv.to,
          promote: Piece.canPromote(p.kind) && mustPromote(p.kind, mv.to.y, color),
        };
        const undo = applyMove(shogi, m);
        const ok = !isKingInCheck(shogi, color);
        undoMove(shogi, undo);
        if (ok) return true;
      }
    }
  }
  const drops = shogi.getDropsBy(color);
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    const m = { drop: true, to: d.to, kind: d.kind };
    const undo = applyMove(shogi, m);
    const ok = !isKingInCheck(shogi, color);
    undoMove(shogi, undo);
    if (ok) return true;
  }
  return false;
}

/**
 * Generates all legal moves (board moves + promotions + drops) for side to move.
 * Enforces:
 * - king safety (no self-check)
 * - dead-end forced promotion
 * - uchifuzume (pawn drop checkmate is illegal in Shogi)
 */
export function generateLegalMoves(shogi) {
  const color = shogi.turn;
  const opp = Piece.oppositeColor(color);
  const legal = [];

  for (let x = 1; x <= 9; x++) {
    for (let y = 1; y <= 9; y++) {
      const p = shogi.get(x, y);
      if (!p || p.color !== color) continue;
      const targetMoves = shogi.getMovesFrom(x, y);
      const canProm = Piece.canPromote(p.kind);
      const fromZone = isInPromotionZone(y, color);

      for (let i = 0; i < targetMoves.length; i++) {
        const to = targetMoves[i].to;
        const capturePiece = shogi.get(to.x, to.y);
        const capKind = capturePiece ? capturePiece.kind : null;
        const toZone = isInPromotionZone(to.y, color);
        const forced = canProm && mustPromote(p.kind, to.y, color);

        const options = [];
        if (canProm && (fromZone || toZone)) {
          options.push(true);
          if (!forced) options.push(false);
        } else {
          options.push(false);
        }

        for (let oi = 0; oi < options.length; oi++) {
          const promote = options[oi];
          const m = {
            drop: false,
            from: { x, y },
            to,
            kind: p.kind,
            promote,
            capture: capKind,
          };
          const undo = applyMove(shogi, m);
          const selfCheck = isKingInCheck(shogi, color);
          if (!selfCheck) {
            m.givesCheck = isKingInCheck(shogi, opp);
            legal.push(m);
          }
          undoMove(shogi, undo);
        }
      }
    }
  }

  const drops = shogi.getDropsBy(color);
  for (let i = 0; i < drops.length; i++) {
    const d = drops[i];
    const m = {
      drop: true,
      to: d.to,
      kind: d.kind,
      promote: false,
      capture: null,
    };
    const undo = applyMove(shogi, m);
    const selfCheck = isKingInCheck(shogi, color);
    if (!selfCheck) {
      const givesCheck = isKingInCheck(shogi, opp);
      let illegalUchifuzume = false;
      if (m.kind === "FU" && givesCheck) {
        illegalUchifuzume = !hasAnyLegalMove(shogi);
      }
      if (!illegalUchifuzume) {
        m.givesCheck = givesCheck;
        legal.push(m);
      }
    }
    undoMove(shogi, undo);
  }

  // Deterministic canonical tie-break by USI string
  for (let i = 0; i < legal.length; i++) {
    legal[i].usi = moveToUsi(legal[i]);
  }
  legal.sort((a, b) => (a.usi < b.usi ? -1 : a.usi > b.usi ? 1 : 0));
  return legal;
}

export function materialDiffBlack(shogi) {
  let diff = 0;
  for (let x = 0; x < 9; x++) {
    for (let y = 0; y < 9; y++) {
      const p = shogi.board[x][y];
      if (!p || p.kind === "OU") continue;
      diff += p.color === Color.Black ? PIECE_VALUE[p.kind] : -PIECE_VALUE[p.kind];
    }
  }
  for (let c = 0; c < 2; c++) {
    const sign = c === Color.Black ? 1 : -1;
    const hArr = shogi.hands[c];
    for (let i = 0; i < hArr.length; i++) {
      diff += sign * HAND_VALUE[hArr[i].kind];
    }
  }
  return diff;
}

/**
 * Static integer evaluation from the perspective of `shogi.turn`.
 */
export function evaluate(shogi) {
  let blackScore = 0;
  let blackKing = null;
  let whiteKing = null;

  for (let x = 0; x < 9; x++) {
    for (let y = 0; y < 9; y++) {
      const p = shogi.board[x][y];
      if (!p) continue;
      if (p.kind === "OU") {
        if (p.color === Color.Black) blackKing = { x: x + 1, y: y + 1 };
        else whiteKing = { x: x + 1, y: y + 1 };
        continue;
      }
      const isBlack = p.color === Color.Black;
      const adv = isBlack ? 8 - y : y; // 0..8 forward progress
      const center = 4 - Math.abs(x - 4); // 0..4 closeness to center file
      let val = PIECE_VALUE[p.kind];
      // Lightweight deterministic positional incentives
      if (p.kind === "FU") val += adv * 6;
      else if (p.kind === "TO" || p.kind === "RY" || p.kind === "UM") val += adv * 10 + center * 6;
      else if (p.kind === "GI" || p.kind === "KI") val += adv * 5 + center * 4;
      else if (p.kind === "KE") val += adv * 4;
      else if (p.kind === "HI" || p.kind === "KA") val += adv * 4 + center * 5;
      blackScore += isBlack ? val : -val;
    }
  }

  for (let c = 0; c < 2; c++) {
    const sign = c === Color.Black ? 1 : -1;
    const hArr = shogi.hands[c];
    for (let i = 0; i < hArr.length; i++) {
      blackScore += sign * HAND_VALUE[hArr[i].kind];
    }
  }

  // Mild king safety / edge bonus (prefer keeping king in back 3 ranks early)
  if (blackKing) {
    blackScore += (blackKing.y - 5) * 6 + Math.abs(blackKing.x - 5) * 4;
  }
  if (whiteKing) {
    blackScore -= (5 - whiteKing.y) * 6 + Math.abs(whiteKing.x - 5) * 4;
  }

  // Check bonus / danger
  if (whiteKing && isSquareAttacked(shogi, whiteKing.x, whiteKing.y, Color.Black)) {
    blackScore += 35;
  }
  if (blackKing && isSquareAttacked(shogi, blackKing.x, blackKing.y, Color.White)) {
    blackScore -= 35;
  }

  return shogi.turn === Color.Black ? blackScore : -blackScore;
}

export function playMatch(sfen, blackAgent, whiteAgent, maxPlies) {
  const shogi = new Shogi();
  shogi.initializeFromSFENString(sfen);

  const actions = [];
  const repCounts = new Map();
  let totalNodes = 0;
  let totalTTHits = 0;
  let plies = 0;
  let outcome = "draw";
  let endReason = "max_plies_reached";

  const bumpRep = () => {
    const key = `${hashPosition(shogi)}:${shogi.turn}`;
    const c = (repCounts.get(key) || 0) + 1;
    repCounts.set(key, c);
    return c;
  };
  bumpRep();

  while (plies < maxPlies) {
    const legal = generateLegalMoves(shogi);
    if (legal.length === 0) {
      const inCheck = isKingInCheck(shogi, shogi.turn);
      if (shogi.turn === Color.Black) {
        outcome = "loss";
        endReason = inCheck ? "checkmate_loss" : "stalemate_loss";
      } else {
        outcome = "win";
        endReason = inCheck ? "checkmate_win" : "stalemate_win";
      }
      break;
    }

    const agent = shogi.turn === Color.Black ? blackAgent : whiteAgent;
    const choice = agent.chooseMove(shogi, legal);
    totalNodes += choice.nodes || 0;
    totalTTHits += choice.ttHits || 0;

    const mv = choice.move;
    applyMove(shogi, mv);
    actions.push(mv.usi);
    plies++;

    // Check immediate checkmate after move
    const oppLegal = generateLegalMoves(shogi);
    if (oppLegal.length === 0) {
      const inCheck = isKingInCheck(shogi, shogi.turn);
      if (shogi.turn === Color.White) {
        outcome = "win";
        endReason = inCheck ? "checkmate_win" : "stalemate_win";
      } else {
        outcome = "loss";
        endReason = inCheck ? "checkmate_loss" : "stalemate_loss";
      }
      break;
    }

    if (bumpRep() >= 4) {
      outcome = "draw";
      endReason = "repetition_draw";
      break;
    }
  }

  return {
    outcome,
    endReason,
    plies,
    actions,
    finalFen: shogi.toSFENString(plies + 1),
    finalMaterialDiff: materialDiffBlack(shogi),
    totalNodes,
    totalTTHits,
  };
}
