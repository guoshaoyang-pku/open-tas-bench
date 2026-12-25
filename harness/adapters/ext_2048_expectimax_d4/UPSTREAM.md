# Upstream: `gabrielecirulli/2048` (`ext_2048_expectimax_d4` — Adaptive Depth-4 Expectimax + TT 8192-Tile Benchmark)

- **Repository:** https://github.com/gabrielecirulli/2048
- **Pinned Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License:** MIT License (Copyright (c) 2014 Gabriele Cirulli)
- **Local Checkout Reused (read-only):** `/tmp/open-tas-ext-batch2/2048`
- **Adapter Reused (read-only):** `harness/adapters/ext_2048/adapter.js`
- **Reference Inspected (read-only):** `harness/adapters/ext_2048_expectimax_d3/`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/tile.js`
  - `js/grid.js`
  - `js/game_manager.js`

## Hard Target & Determinism Contract

- **Level ID:** `standard-4x4-target-8192`
- **Strict Win Condition:** Reach a tile with value `>= 8192` (`keepPlayingAfterWin = true` so the upstream `2048` milestone does not halt play). Runs that end in game over or hit the move budget (`20000`) without an `8192` tile are honestly recorded with `solved: false`.
- **Seeds:** `42` and `99` (seeded Mulberry32 PRNG replacing `Math.random()` inside each isolated Node `vm` context).
- **Solver (`expectimax_d4_bitboard_tt`):**
  - Deterministic adaptive depth-4 Expectimax: searches **depth 4** (`max -> chance` x4 -> `eval`) when `empty_cells <= 8`, and adapts to **depth 3** when `empty_cells >= 9` to keep early-game branching bounded.
  - Cumulative-probability pruning (`cprob < 2e-4` when `empty_cells <= 6`, stricter `cprob < 8e-4` when `empty_cells >= 7`), returning `evalRows` directly on pruned branches.
  - Zero-allocation `4 x 16-bit` row integer representation (4-bit tile exponents `0..15`, covering up to `32768`) with precomputed 65,536-entry `Uint16Array` move tables (`MOVE_LEFT`, `MOVE_RIGHT`), `Uint8Array` empty-count table (`ROW_EMPTY`), and `Float64Array` heuristic table (`ROW_HEUR`).
  - Open-addressed 2,097,152-entry (`2^21`) generation-stamped typed-array transposition table keyed on the 64-bit board `(lo, hi)` + search depth, cleared via generation counter per move for 100% determinism across runs.
  - Fast `evalRows`: removed dead snake-gradient and smoothness computations from `d3` (increasing throughput from ~34–39M nodes/s to ~44–48M nodes/s), retaining `nneonneo/2048-ai`-style row + column lookup (`empty=270`, `merges=700`, `monotonicity^4=-47`, `sum^3.5=-11`, `lost_penalty=200000`) plus rotation-invariant corner bonus (`50 * maxRank^2`).
- **Verification:** Every run is replayed from scratch on two independent fresh Node `vm` contexts; both runs must agree on `stateHash`, `score`, `max_tile`, `empty_cells`, `over`, and `won`.
