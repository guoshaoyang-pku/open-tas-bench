# Upstream Metadata — `ext_js_ludus`

- **Repository**: https://github.com/zxj0302/Ludus
- **Commit**: `7097dc68872b40615c3dd97f43f1e7cf77b6d3b2`
- **License**: MIT (`Copyright (c) 2026 zxj0302`)
- **Language / Engine**: TypeScript pure-logic game modules (`packages/games/src/`), stripped verbatim to zero-dependency ESM `.mjs` via Node.js v22 `module.stripTypeScriptTypes(..., { mode: "transform" })`.
- **Adapted Games (3)**:
  1. `sokoban` — 3 built-in classic levels (`sokoban_level1`, `sokoban_level2`, `sokoban_level3`). Exact solver: `solveSokobanBFS` (BFS + deadlock pruning).
  2. `fifteen` — 3 deterministic seeded levels via `mulberry32` (`fifteen_d12` seed 42, `fifteen_d18` seed 1337, `fifteen_d24` seed 2026). Exact solver: `solveFifteen` (A* with admissible Manhattan heuristic).
  3. `lights_out` — 3 deterministic seeded 5×5 levels via `mulberry32` (`lights_out_5x5_easy` seed 42, `lights_out_5x5_medium` seed 1337, `lights_out_5x5_hard` seed 2026). Exact solver: `solveLightsOut` (GF(2) Gaussian elimination + minimum Hamming weight coset search).
- **Excluded Games**: Snake (not present in upstream; strictly excluded per open-tas-bench curation rule).
- **Determinism**: 100% double-run verified (`18/18` exact match across `determinism_hash`, `actions_sha256`, `state_sha256`, `solved`, and `frames_or_moves`).
- **Metric**: `metric_label: "moves"`, `higher_is_better: false`.
