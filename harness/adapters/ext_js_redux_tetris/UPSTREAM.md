# ext_js_redux_tetris

- **Upstream repo**: https://github.com/davidgtonge/redux-tetris
- **License**: MIT
- **Commit**: `c55c6c84`
- **Tests**: 36/36 vitest passing (unmodified upstream)
- **Engine**: Pure Redux + Ramda + TypeScript (`src/tetris/tetris.ts`), 12x20 board, `gamespeed = 12`, line-clear score `25 ** newRowsRequired` (1=25, 2=625, 3=15,625, 4=390,625) + `+1` per slow tick.
- **Bundling**: Unmodified `src/tetris/index.ts` bundled with `rolldown v1.0.3` into self-contained `core_bundle.mjs` (85 KB, zero external dependencies).
- **Determinism**: Single `Math.random()` call at `src/tetris/tetris.ts:34` (`randomShape`). Replaced cleanly at runtime via Mulberry32 seeded PRNG wrapper (`withSeededRandom`) without altering any game rules.
- **Actions**: `T` (`tick`), `L` (`moveLeft`), `R` (`moveRight`), `U` (`rotate`), `D` (`moveDown`).
- **Horizon**: `marathon_500p` (500 pieces).
- **Solvers**:
  - `baseline_greedy_1ply`: 1-ply greedy height/holes/bumpiness evaluator (no lookahead, no Tetris well).
  - `tas_beam32_well`: Beam search (`W=32`) over the seeded piece sequence preserving a clean column-11 Tetris well to maximize `25^k` line clears.
