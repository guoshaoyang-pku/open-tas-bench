# Upstream: `robertrypula/simple-tetris`

- **Repository**: `https://github.com/robertrypula/simple-tetris`
- **Commit SHA**: `64bda72bd826a8e64a60c53e0a238e64842fc344`
- **Version**: `1.3.0-rc`
- **License**: MIT (file named `LICENCE` at repo root; Copyright (c) 2018 Robert Rypuła)
- **Screening**: Batch 43 #7 (`PASS_CORE`, 13/13 Jest tests passed)
- **Runtime coupling**:
  - `Math.random`: 1 (`src/lib/game/utilities.ts:24`, `getRandomInt`) — deterministically seeded via Mulberry32 PRNG in `adapter.mjs`
  - `Date.now` / `performance.now` / `document` / `window` / `requestAnimationFrame`: 0
- **Core bundle**: `core_bundle.mjs` (18.3 KB ESM, zero external dependencies), bundled unmodified from `src/lib/game/` via `esbuild`.

## Honest Notes on Upstream v1.3.0-rc WIP Scope

The TypeScript Redux-style core in `src/lib/game/` was left unfinished by upstream in 2018 (the README documents moving on to the standalone HTML version `!-even-simpler-tetris/index.html` and later `bare-blocks`):
1. `reducers/matrix.reducer.ts` initializes the default `10x20` board to `DEVELOPMENT_MATRIX_20_10` (pre-filled rows 8–19 with gaps). This adapter keeps that exact default starting board verbatim.
2. `actions/game-loop.actions.ts` does not lock a landed tetrimino into `matrix.blocks` (`// TODO attach to matrix in 1.4.x`), clear full rows, score lines, or detect game over.
3. `adapter.mjs` runs every action (`L`, `R`, `U`, `H`, `T`) through the unmodified upstream `gameLoopIteration` / `SimpleStore` / `isNotCollidingSelector`, and completes those four documented TODOs cleanly at the exact landing tick:
   - attach landed tetrimino cells to `matrix.blocks`
   - clear completely filled rows
   - classic Tetris line-clear scoring `[0, 40, 100, 300, 1200]`
   - spawn-collision game-over detection

## Action Vocabulary & Determinism

- Tick rate: `25 Hz` (`TIME_STEP_DURATION = 40 ms`), `AUTO_MOVE_DOWN_TIME_STEPS = 20`
- Action tokens:
  - `L`: `KEY_CODE_LEFT`
  - `R`: `KEY_CODE_RIGHT`
  - `U`: `KEY_CODE_ROTATE` (clockwise, no wall kicks — exact upstream behavior)
  - `H`: `KEY_CODE_HARD_DROP`
  - `T`: advance `timeStep += 1` and invoke `gameLoopIteration(store, timeStep * 40)`
- Level: `dev_matrix_500p` (500-piece horizon starting from `DEVELOPMENT_MATRIX_20_10`)
- Verified double-run equivalence on seeds `42` and `99` for both `baseline_greedy_1ply` and `tas_beam32_tetris_well`.
