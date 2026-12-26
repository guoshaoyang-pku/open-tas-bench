# ext_js_mancala — Upstream Provenance

- **Upstream Repository**: https://github.com/boisedude/mancala-game
- **License**: MIT (`LICENSE.upstream`, Copyright (c) 2025 Play Coop Games)
- **Pinned Commit SHA**: `52e2aa5070130aa5e973739d95fbcd978d68bdcb`
- **Batch Screen Status**: Batch 52 `PASS_WITH_SHIM`
- **Runtime**: Node.js v22.24.0 (`--experimental-strip-types --import ./shim_alias.mjs`)

## Vendored Minimal Core (Unmodified)
- `upstream/src/lib/mancalaRules.ts` — 6x4 Kalah rules, move validation, sowing, capture, extra-turn, game-over sweep
- `upstream/src/lib/engine.ts` — Negamax alpha-beta + iterative deepening + Zobrist TT (`searchBestMove`, `clearTranspositionTable`)
- `upstream/src/lib/sowing.ts` — Stone-by-stone sowing frame generator (`buildSowFrames`, exercised on every move)
- `upstream/src/types/mancala.types.ts` — Shared TypeScript types

## Shim Notes
- `shim_alias.mjs` uses Node v22's built-in `module.registerHooks` to map `@/lib/*` and `@/types/*` to `upstream/src/` and resolve extensionless relative `.ts` imports. Zero `npm install`, zero bundling, zero edits to upstream TypeScript files.
- To guarantee 100% double-run determinism, both search agents and the fixed opponent use `varietyMargin: -1`, `clearTT: true`, and `timeMs: 600000` (bounded strictly by deterministic `maxDepth` and `maxNodes`, never wall-clock).

## Benchmark Setup
- **Metric**: `Final stone margin (P1 store - P2 store, higher is better)` (`higher_is_better: true`)
- **Solved Criterion**: `winner === 1` (win = `true`; draw or loss = `false`), recorded in `extra.solved` (and top-level `solved` checked against `replay.schema.json`).
- **Fixed Opponent (P2)**: Upstream `engine.ts` alpha-beta (`maxDepth=4`, `maxNodes=25000`, `varietyMargin=-1`, `clearTT=true`).
- **Agents (P1)**:
  - `baseline_greedy_d1_v1`: 1-ply greedy max-capture + extra-turn heuristic (tie-break: pit index descending).
  - `tas_alphabeta_id_v1`: Upstream `engine.ts` iterative-deepening negamax alpha-beta (`maxDepth=10`, `maxNodes=250000`, `varietyMargin=-1`, `clearTT=true`).
