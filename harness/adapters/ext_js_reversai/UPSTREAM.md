# Upstream Provenance: `ext_js_reversai`

- **Repository**: https://github.com/Luunynliny/ReversAi
- **Commit SHA**: `92c73750a82f740eac780f95c2f91a7d58001098` (`92c73750a82f`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`, Copyright (c) 2021 Thomas Mattone)
- **Runtime**: Node.js v22 ESM (uses upstream `src/game.js` and `src/static.evaluation.js` unmodified)
- **Batch**: Batch 68 `PASS_CORE`

## Adapter Design

- **Game**: 8x8 Reversi/Othello played directly through upstream `Game` (`placePiece`, `updateSandwiches`, `STATE`) and scored with upstream `StaticEvaluation` (`coinParity`, `coinActualMobility`, `coinPotentialMobility`, `cornersCaptured`, `staticWeights`).
- **Openings (`scenarios.mjs`)**: 8 deterministic classic openings (`std_start`, `tiger`, `rose_tamenori`, `cow`, `diagonal`, `parallel`, `heath`, `perpendicular`) played from the initial 4-disc board.
- **Agents (`solver.mjs`)**:
  - `baseline`: Greedy disc-flip maximizer (tie-break lexicographically).
  - `tas_solver`: Depth-4 alpha-beta minimax solver using upstream `StaticEvaluation` with proper forced-pass turn handling, exact terminal disc-diff scoring, and positional move ordering.
- **Opponent (White)**: `opp_static_d1` — deterministic depth-1 evaluator using upstream `StaticEvaluation` (tie-break lexicographically).
- **Metric**: Final Black disc differential (`black - white`, `higher_is_better: true`); `solved` is `true` when Black wins (`black > white`).
- **Verification**: Each opening × agent pair is executed twice independently on `pro5kvrdma2` (`nice -n 10`, CPU-only, Node v22). Replays are marked `verified_double_run: true` only when `actions_sha256`, `state_sha256`, and `determinism_hash` match bit-for-bit across both runs.
