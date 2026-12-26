# Upstream Metadata: `Amey-Thakur/MINESWEEPER`

- **Repository**: https://github.com/Amey-Thakur/MINESWEEPER
- **Commit**: `90d62991929cc4d36c1ef09d254fdcad189f76ba`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Amey Thakur, copied verbatim to `LICENSE.upstream`)
- **Language**: JavaScript (ES6 modules, zero external runtime dependencies)
- **Batch 54 status**: `PASS_CORE`
- **Adapter ID**: `ext_js_amey_minesweeper`

## Vendored Files (verbatim from `Source Code/js/`)

- `vendor/constants.js` — `DIFFICULTY` (`BEGINNER` 9x9/10, `INTERMEDIATE` 16x16/40, `EXPERT` 16x30/99), `GAME_STATE`
- `vendor/engine/SeedRNG.js` — Mulberry32 deterministic 32-bit PRNG
- `vendor/engine/BoardEngine.js` — Contiguous `Uint8Array` bit-packed grid state manager (`CELL_MINE`, `CELL_REVEALED`, `CELL_FLAGGED`, `CELL_NEIGHBORS`)
- `vendor/engine/CSPSolver.js` — Local single-pass constraint satisfaction solver (`solve() -> { safeCells, mines }`)
- `vendor/engine/FloodFill.js` — Iterative pointer-queue BFS flood fill for zero-neighbor regions
- `vendor/package.json` — Minimal `{"type": "module"}` declaration so Node.js v22 loads the verbatim upstream `.js` ES modules without modification.

## Headless Determinism Notes

1. `SeedRNG` uses `this.seed = seed || Math.floor(Math.random() * 0xffffffff)`. All curated scenarios pass strictly positive integer seeds, and `engine.mjs` also installs a deterministic Mulberry32 `Math.random` shim during construction as a defensive guarantee (restored immediately after).
2. `BoardEngine.placeMines()` enforces a safe 3x3 opening centered on the first click coordinate.
3. No DOM, canvas, worker, or timer dependencies exist in any vendored engine file.
