# ext_js_azul_ludometer — Upstream Provenance

- **Upstream Repository**: https://github.com/RemiFabre/ludometer
- **License**: MIT (`LICENSE.upstream`, Copyright (c) 2026 Rémi Fabre)
- **Pinned Commit SHA**: `c86f09a32e483a779f166e4f9efdeb961c8dd778`
- **Batch Screen Status**: Batch 54 `PASS_CORE`
- **Runtime**: Node.js v22.24.0 (pure ES module, zero external dependencies, zero DOM, zero `Math.random`)

## Vendored Minimal Core (Unmodified)
- `upstream/web/player/js/engine.js` — Official 2-player Azul rules engine (`AzulState`, `Rng`, `ScriptedRng`, `ACTION_SPACE`, `ENCODED_SIZE`, `WALL_IDX`, `CUM_PENALTY`, `ROW_BONUS`, `COL_BONUS`, `COLOR_BONUS`, `encodeAction`, `decodeAction`, `wallCol`).

## Determinism Notes
- The vendored `engine.js` injects a seeded mulberry32 PRNG (`Rng`) consumed exclusively at round refills.
- Zero `Math.random()`, `Date.now()`, `performance.now()`, or DOM references exist in `engine.js`.
- Every replay records deterministic action strings (`P{player}:{src}:{color}:{dest}`), `actions_sha256`, `state_sha256`, and `determinism_hash`, verified via 2x independent executions.

## Benchmark Setup
- **Metric**: `Final score margin (P0 - P1, higher is better)` (`higher_is_better: true`)
- **Solved Criterion**: `outcome === 1.0` (P0 win = `true`; draw or loss = `false`), recorded at top-level `solved` and propagated into `extra.solved`.
- **Scenarios**: 8 diverse deterministic 2-player Azul setups (5 full seeded deals, 1 midgame adjacency race, 1 high-penalty floor-pressure position, 1 tight endgame).
- **Fixed Opponent (P1)**: `deterministic_heuristic_1ply` — 1-ply wall-adjacency + line-completion + floor-penalty heuristic (tie-break: ascending `actionId`).
- **Agents (P0)**:
  - `baseline_greedy_v1`: Greedy immediate-line / low-penalty heuristic (maximizes tiles placed without overflow, avoids floor penalties, ignores adjacency and end-game set bonuses).
  - `tas_alphabeta_v1`: Deterministic beam-pruned negamax alpha-beta lookahead (searches full projected wall adjacency, column/row/color bonuses, floor penalties, and exact seeded round refills across round boundaries).
