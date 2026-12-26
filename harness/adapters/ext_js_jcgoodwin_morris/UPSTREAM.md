# Upstream Provenance: `ext_js_jcgoodwin_morris`

- **Repository**: https://github.com/jcgoodwin86/nine-man-morris
- **Commit SHA**: `ac5cbb59e01f1931cabaad608c6c310e32a2fba8` (`ac5cbb59e01f`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`, Copyright (c) 2024 Joseph Goodwin)
- **Runtime**: Node.js v22 ESM (imports upstream `src/utils/boardGenerator.js` and `src/utils/getMoveLocations.js` unmodified with a minimal headless shim)
- **Batch**: Batch 69 `PASS_WITH_SHIM`

## Adapter Design

- **Shim (`shim.mjs`)**: Imports upstream `generateInitialBoard()` and `getMoveLocations()` directly to construct the canonical 24-node Nine Men's Morris graph, adjacency list, and 16 three-in-a-row mills derived from the 13x13 board geometry (`P`, `H`, `V`). Implements full standard rules headlessly (Phase 1 placement of 9 pieces each, Phase 2 sliding along upstream adjacency, Phase 3 flying at 3 pieces, mill capture preferring non-mill pieces, win when opponent has <3 pieces or no legal moves, draw at 120 plies).
- **Openings (`scenarios.mjs`)**: 8 deterministic opening prefixes (`std_start`, `outer_corners`, `middle_cross`, `inner_hub`, `mill_threat`, `diagonal_lock`, `center_band`, `wide_flank`).
- **Agents (`solver.mjs`)**:
  - `baseline`: Greedy mill baseline (takes immediate mill captures, blocks opponent 2-in-a-row threats, prefers higher-degree intersections, deterministic tie-breaking).
  - `tas_solver`: Alpha-beta negamax solver (depth 3 in placement/midgame, depth 2 in flying phase) with move ordering (captures, mill blocks, intersection degree) and material/mill/threat/mobility evaluation.
- **Opponent (Black)**: `opp_mill_d1` — deterministic depth-1 tactical evaluator.
- **Metric**: Final White piece differential (`white - black`, `higher_is_better: true`); `solved` is `true` when White wins (`outcome === "win"`).
- **Verification**: Each opening × agent pair is executed twice independently on `pro5kvrdma2` (`nice -n 10`, CPU-only, Node v22). Replays are marked `verified_double_run: true` only when `actions_sha256`, `state_sha256`, and `determinism_hash` match bit-for-bit across both runs.
