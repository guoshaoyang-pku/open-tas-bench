# Upstream: `gabrielecirulli/2048` (`ext_2048_expectimax_d3` — Depth-3 Expectimax + TT 4096-Tile Benchmark)

- **Repository:** https://github.com/gabrielecirulli/2048
- **Pinned Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License:** MIT License (Copyright (c) 2014 Gabriele Cirulli)
- **Local Checkout Reused (read-only):** `/tmp/open-tas-ext-batch2/2048`
- **Adapter Reused (read-only):** `harness/adapters/ext_2048/adapter.js`
- **Reference Inspected (read-only):** `harness/adapters/ext_2048_expectimax_d2/`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/tile.js`
  - `js/grid.js`
  - `js/game_manager.js`

## Hard Target & Determinism Contract

- **Level ID:** `standard-4x4-target-4096`
- **Strict Win Condition:** Reach a tile with value `>= 4096` (`keepPlayingAfterWin = true` so the upstream `2048` milestone does not halt play). Runs that end in game over or hit the move budget (`20000`) without a `4096` tile are honestly recorded with `solved: false`.
- **Seeds:** `42` and `99` (seeded Mulberry32 PRNG replacing `Math.random()` inside each isolated Node `vm` context).
- **Solver (`expectimax_d3_bitboard_tt`):**
  - Deterministic depth-3 Expectimax (`max -> chance -> max -> chance -> max -> chance -> eval`, i.e., 3 full player-chance turns).
  - Zero-allocation `4 x 16-bit` row integer representation (4-bit tile exponents `0..15`, covering up to `32768`) with precomputed 65,536-entry `Uint16Array` move tables (`MOVE_LEFT`, `MOVE_RIGHT`), `Uint8Array` empty-count table (`ROW_EMPTY`), and `Float64Array` heuristic table (`ROW_HEUR`).
  - Open-addressed 1,048,576-entry (`2^20`) generation-stamped typed-array transposition table keyed on the 64-bit board `(lo, hi)` + search depth, cleared via generation counter per move for 100% determinism across runs.
  - Deterministic cumulative-probability cutoff (`cprob < 1e-4` returns `evalRows` directly without biasing the weighted expectation).
  - Tuned heuristic: `nneonneo/2048-ai`-style row + column lookup (`empty=270`, `merges=700`, `monotonicity^4=-47`, `sum^3.5=-11`, `lost_penalty=200000`) plus a rotation-invariant corner bonus (`50 * maxRank^2`). Smoothness (`18`/`5`/`10`) and heavy snake/corner (`350`) terms were ablated against seeds `42` and `99` and disabled (`0.0`) after they hurt search survival.
- **Verification:** Every run is replayed from scratch on two independent fresh Node `vm` contexts; both runs must agree on `stateHash`, `score`, `max_tile`, `empty_cells`, `over`, and `won`.
