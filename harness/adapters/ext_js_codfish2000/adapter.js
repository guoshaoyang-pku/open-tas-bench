#!/usr/bin/env node
'use strict';

/**
 * Deterministic headless Node.js adapter for unmodified deluf/codfish-2000
 * (MIT, pinned commit fe22a1d3bffd900744bc24a3c9a1327b58a96320).
 *
 * Loads js/game.js, js/move_generation.js, and js/engine.js inside a clean
 * vm context with minimal browser stubs (window.alert, getKeyByValue).
 * Opening book is disabled; pure fixed-depth alpha-beta miniMax is invoked.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DEFAULT_UPSTREAM_DIR = '/tmp/open-tas-ext-batch15/codfish-2000';

function parseArgs(argv) {
  const args = { upstream: DEFAULT_UPSTREAM_DIR, fen: '', depth: 1 };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--upstream' && argv[i + 1]) {
      args.upstream = argv[++i];
    } else if (a === '--fen' && argv[i + 1]) {
      args.fen = argv[++i];
    } else if (a === '--depth' && argv[i + 1]) {
      args.depth = parseInt(argv[++i], 10);
    } else {
      throw new Error(`Unknown or incomplete argument: ${a}`);
    }
  }
  if (!args.fen) {
    throw new Error('Missing required --fen argument');
  }
  if (!Number.isInteger(args.depth) || args.depth < 1) {
    throw new Error(`Invalid --depth: ${args.depth}`);
  }
  return args;
}

function loadEngine(upstreamDir) {
  const sandbox = {
    console,
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    Infinity,
    window: {
      alert(msg) {
        throw new Error(`codfish-2000 window.alert: ${msg}`);
      },
    },
    getKeyByValue(object, value) {
      return Object.keys(object).find((key) => object[key] == value);
    },
    __nodes: 0,
  };

  const ctx = vm.createContext(sandbox);
  const files = ['js/game.js', 'js/move_generation.js', 'js/engine.js'];
  for (const rel of files) {
    const full = path.join(upstreamDir, rel);
    const code = fs.readFileSync(full, 'utf8');
    vm.runInContext(code, ctx, { filename: full });
  }

  // Wrap miniMax at the global scope to count exact nodes deterministically
  // without modifying upstream files.
  vm.runInContext(
    `
    const __origMiniMax = miniMax;
    miniMax = function(depth, alpha, beta) {
      __nodes += 1;
      return __origMiniMax(depth, alpha, beta);
    };
    `,
    ctx,
    { filename: 'adapter_instrument.js' }
  );

  return ctx;
}

function runSingle(upstreamDir, fen, depth) {
  const ctx = loadEngine(upstreamDir);
  const t0 = process.hrtime.bigint();

  const payload = vm.runInContext(
    `
    (function() {
      const fen = ${JSON.stringify(fen)};
      const depth = ${JSON.stringify(depth)};
      GAME.parseFEN(fen);
      GAME.is_in_book_theory = false;
      OPENING_BOOK = undefined;
      __nodes = 0;

      const legalMoves = findLegalMoves(GAME.to_play);
      if (legalMoves.length === 0) {
        return {
          legal_moves_count: 0,
          bestmove: '',
          san: '',
          score_type: 'terminal',
          score_value: 0,
          nodes: 0,
          raw_eval: 0,
          side_to_move: GAME.to_play === PLAYERS.WHITE ? 'w' : 'b'
        };
      }

      const sideToMove = GAME.to_play === PLAYERS.WHITE ? 'w' : 'b';
      const res = miniMax(depth, -Infinity, Infinity);
      const evalVal = res[0];
      const bestMove = res[1];
      const san = res[2] || '';

      let bestmoveUci = '';
      if (bestMove) {
        const decoded = decodeMove(bestMove);
        const startSq = decoded[0];
        const endSq = decoded[1];
        const startPiece = decoded[2];
        const isPromo = decoded[4];
        const [sf, sr] = _120toFR(startSq);
        const [ef, er] = _120toFR(endSq);
        bestmoveUci = sf + sr + ef + er;
        if (isPromo) {
          bestmoveUci += getKeyByValue(PIECES, startPiece).toLowerCase();
        }
      }

      let scoreType = 'cp';
      let scoreValue = 0;
      if (evalVal === Infinity) {
        scoreType = 'mate';
        scoreValue = 1;
      } else if (evalVal === -Infinity) {
        scoreType = 'mate';
        scoreValue = -1;
      } else if (Number.isFinite(evalVal)) {
        scoreType = 'cp';
        scoreValue = Math.round(evalVal * 100);
      } else {
        scoreType = 'unknown';
        scoreValue = 0;
      }

      return {
        legal_moves_count: legalMoves.length,
        bestmove: bestmoveUci,
        san: san,
        score_type: scoreType,
        score_value: scoreValue,
        nodes: __nodes,
        side_to_move: sideToMove,
        raw_eval_finite: Number.isFinite(evalVal) ? Math.round(evalVal * 10000) / 10000 : String(evalVal)
      };
    })();
    `,
    ctx
  );

  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  payload.elapsed_ms = Math.round(elapsedMs * 1000) / 1000;
  return payload;
}

function main() {
  const args = parseArgs(process.argv);
  const result = runSingle(args.upstream, args.fen, args.depth);
  process.stdout.write(JSON.stringify(result) + '\n');
}

main();
