# Upstream Source Metadata: `ext_ts_ladrilho`

- **Repository:** https://github.com/gcangussu/ladrilho
- **Commit SHA:** `4469b797747ab225ad43754c813823fd7e40a253`
- **Short SHA:** `4469b797747a`
- **License:** MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Copyright:** Copyright (c) 2026 Gabriel Cangussu
- **Vendored Subset:** `packages/engine/src/*.ts` (zero-DOM, zero-dependency deterministic 2-player Azul rules engine)
- **Batch Screen:** Batch 60 (`PASS_CORE`)

## Deterministic Runtime Shim

`ts_shim.mjs` registers a Node.js ESM `resolve` hook mapping relative `.js` imports (e.g. `./constants.js`) to their corresponding `.ts` source files so Node v22 executes the vendored TypeScript engine natively with zero build step and zero runtime dependencies.

## Evaluation Setup

- 8 diverse deterministic seeded 2-player Azul matches (`newGame(seed)`) using the engine's built-in seeded PRNG (`Rng`).
- Fixed deterministic opponent (Player 1): `opponent_balanced_v1` (prefers completing pattern lines, penalizes floor overflow, ties broken canonically by action ID).
- Player 0 policies compared head-to-head:
  - **Baseline (`baseline_greedy_v1`):** Greedy immediate tile placement into pattern lines (minimizes immediate floor overflow, maximizes immediate placed count and `placementValue` without lookahead or end-game bonus foresight).
  - **TAS (`tas_lookahead_bonus_v1`):** Multi-factor strategic policy with 1-ply opponent reply lookahead, speculative round-end wall evaluation, floor penalty avoidance (including first-player marker cost), row/column/color bonus progression (`+2` row, `+7` col, `+10` color), and score-margin optimization.
- `solved: true` is recorded strictly when Player 0 wins (`outcome(state) === 1`). Draws and losses are recorded honestly with `solved: false`.
