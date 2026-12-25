# Upstream: `gabrielecirulli/2048` (`ext_2048_expectimax_d4_s99` — Tuned Adaptive Depth-4 Expectimax + TT, 8192 on Both Seeds)

- **Repository:** https://github.com/gabrielecirulli/2048
- **Pinned Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License:** MIT License (Copyright (c) 2014 Gabriele Cirulli)
- **Local Checkout Reused (read-only):** `/tmp/open-tas-ext-batch2/2048`
- **Adapter Reused (read-only):** `harness/adapters/ext_2048/adapter.js`
- **Reference Inspected (read-only):** `harness/adapters/ext_2048_expectimax_d4/`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/tile.js`
  - `js/grid.js`
  - `js/game_manager.js`

## Hard Target & Determinism Contract

- **Level ID:** `standard-4x4-target-8192`
- **Strict Win Condition:** Reach a tile with value `>= 8192` (`keepPlayingAfterWin = true` so the upstream `2048` milestone does not halt play). Runs that end in game over or hit the move budget (`20000`) without an `8192` tile are honestly recorded with `solved: false`.
- **Seeds:** `42` and `99` (seeded Mulberry32 PRNG replacing `Math.random()` inside each isolated Node `vm` context).
- **Solver (`expectimax_d4_s99_bitboard_tt`):**
  - Identical architecture to `ext_2048_expectimax_d4` with **4x tighter cumulative-probability pruning**: `CPROB_THRESH_BASE = 5e-5` (was `2e-4`) when `empty_cells <= 6`, and `CPROB_THRESH_OPEN = 2e-4` (was `8e-4`) when `empty_cells >= 7`. This allows rare 4-tile spawns to propagate deeper through the expectimax tree while keeping total runtime at ~12s for both seeds combined.
  - Deterministic adaptive depth-4 Expectimax: searches **depth 4** (`max -> chance` x4 -> `eval`) when `empty_cells <= 8`, and adapts to **depth 3** when `empty_cells >= 9`.
  - Zero-allocation `4 x 16-bit` row integer representation (4-bit tile exponents `0..15`, covering up to `32768`) with precomputed 65,536-entry `Uint16Array` move tables (`MOVE_LEFT`, `MOVE_RIGHT`), `Uint8Array` empty-count table (`ROW_EMPTY`), and `Float64Array` heuristic table (`ROW_HEUR`).
  - Open-addressed 2,097,152-entry (`2^21`) generation-stamped typed-array transposition table keyed on the 64-bit board `(lo, hi)` + search depth, cleared via generation counter per move for 100% determinism across runs.
  - Fast `evalRows`: `nneonneo/2048-ai`-style row + column lookup (`empty=270`, `merges=700`, `monotonicity^4=-47`, `sum^3.5=-11`, `lost_penalty=200000`) plus rotation-invariant corner bonus (`50 * maxRank^2`).
- **Verification:** Every run is replayed from scratch on two independent fresh Node `vm` contexts; both runs must agree on `stateHash`, `score`, `max_tile`, `empty_cells`, `over`, and `won`.

## Verified Results (vs `ext_2048_expectimax_d4`)

| Seed | `d4` (baseline) | `d4_s99` (tuned `cprob=5e-5/2e-4`) | Moves (`d4`/`d3`) | Nodes/s | Elapsed | Determinism Hash |
| --- | --- | --- | --- | --- | --- | --- |
| `42` | `8192 / 96,836` (`solved=true`) | **`8192 / 96,908` (`solved=true`)** | `3,735` (`3,705`/`30`) | `47,323,123` | `6.4802s` | `sha256:cb2d8c03b8adb1927ce9f6418657b86356e7e7c29964ca93288e5813ffaa8335` |
| `99` | `4096 / 65,120` (`solved=false`) | **`8192 / 97,068` (`solved=true`)** | `3,767` (`3,741`/`26`) | `48,651,070` | `5.5248s` | `sha256:9be9bc6187af426ec9d5ae73ab0ab0580a7a5c0ca6d97139ebea5cdf9b696696` |
