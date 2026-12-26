# Upstream Metadata: ext_js_quindici

- **Repository**: `justinpobrien/quindici`
- **URL**: https://github.com/justinpobrien/quindici
- **Commit SHA**: `af927ecf7f66680360bdc66ca766e6e61e38c6d2` (`af927ecf7f66`)
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from `LICENSE.txt`)
- **Language**: JavaScript (ES6 / Node.js v22)
- **Batch**: Batch 64 (`PASS_WITH_SHIM`)

## Vendored Files (verbatim, unmodified)

- `vendor/puzzle.js` ← `js/puzzle.js`
- `vendor/scoring.js` ← `js/scoring.js`
- `vendor/solverWorker.js` ← `solver/solverWorker.js`

## Determinism & Shim Notes

- `js/puzzle.js` and `js/scoring.js` export directly via CommonJS `module.exports` with zero DOM calls during state transitions or scoring.
- `solver/solverWorker.js` is an exact IDA* solver (Manhattan distance + linear conflict) written for a Web Worker. This adapter loads it verbatim inside a minimal `node:vm` sandbox supplying `onmessage` and `postMessage` — no upstream code modifications.
- All 8 benchmark puzzles are generated deterministically from `Puzzle.GOAL` using a fixed-seed Mulberry32 PRNG random walk (no immediate backtrack) with varying scramble depths.
- Scoring uses upstream `Scoring.score({ par, moves, seconds: 0, hints: 0 })` where `par` is the exact IDA* optimal move count; at deterministic `seconds: 0` (`pace = 1.0`), `score = round(1000 * (par / moves)^2)` for solved runs and `0` for unsolved runs.
- `Math.random()`, `Date.now()`, and `performance.now()` are excluded from all state transitions, move choices, and hashes.
