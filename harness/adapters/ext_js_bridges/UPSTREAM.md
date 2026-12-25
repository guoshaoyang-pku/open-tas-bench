# ext_js_bridges — Upstream Metadata

- **Repository**: https://github.com/tonivrbic/bridges-generator
- **Package**: `bridges-generator` v1.1.0
- **Commit**: `8ef50a81cc2d5f96922dcf3edb1d3d4fe72b59c1` (`8ef50a8`)
- **Language**: TypeScript (prebuilt ESM bundle `lib/index.js`, imported under Node.js v22.24.0)
- **License**: MIT (Copyright (c) 2017 tonivrbic)
- **Shims Applied (`PASS_WITH_SHIM`)**:
  - **Seeded PRNG Shim (`withSeededRandom`)**: Replaces `Math.random()` (12 call sites in upstream puzzle generation) with deterministic Mulberry32 PRNG and restores it after generation. Zero clock calls (`Date.now=0`, `performance.now=0`).
  - **Solver Dependency Shim (`shim_bridges_solver.mjs`)**: Pure-JS drop-in replacement for the external `bridges-solver` package (`solver(puzzle, limit)`), backed by our exact Hashiwokakero constraint-propagation + MRV backtracking solver to guarantee every generated puzzle has a unique solution.
- **Curated Puzzles (8 diverse seeded Hashiwokakero puzzles)**:
  - `5x5` (6 islands, easy, seed `101`), `6x6` (8 islands, easy, seed `202`)
  - `7x7` (10 islands, medium, seed `303`), `8x8` (14 islands, medium, seed `404`)
  - `9x9` (18 islands, hard, seed `505`), `10x10` (22 islands, hard, seed `606`)
  - `11x11` (26 islands, extra-hard, seed `707`), `12x12` (30 islands, extra-hard, seed `808`)
- **Benchmark Agents**:
  - `baseline_greedy_forced_v1`: Single-pass forced-bridge deduction only (no iteration, no isolation pruning, no backtracking) — **0/8 cleared**
  - `tas_exact_csp_bt_v1`: Exact constraint propagation (crossing exclusion, island degree bounds, 2-island isolation pruning, connectivity pruning) + MRV backtracking (`limit: 2` uniqueness proof) — **8/8 cleared**
- **Metric**: `Penalty-adjusted bridge edits (actions + 10000 if unsolved, lower is better)` (`higher_is_better: false`), with top-level `solved` propagated into `extra.solved`.
- **Verification**: All generation, solving, and strict double-run determinism checks (`determinism_hash`, `actions_sha256`, `state_sha256`) executed off-Mac on `pro5kvrdma2` (`nice -n 10`, CPU-only, `/dev/shm/bridges_work`, cleaned after transfer).
