# Upstream: `gabrielecirulli/2048` (`ext_2048_expectimax_d5` — Adaptive Depth-5 C Bitboard Expectimax + 4M TT, Dual-16384)

- **Repository:** https://github.com/gabrielecirulli/2048
- **Pinned Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License:** MIT License (Copyright (c) 2014 Gabriele Cirulli)
- **Adapter Reused (read-only):** `harness/adapters/ext_2048/adapter.js`
- **Reference Inspected (read-only):** `harness/adapters/ext_2048_expectimax_d4_s99/`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/tile.js`
  - `js/grid.js`
  - `js/game_manager.js`

## Hard Target & Determinism Contract

- **Level ID:** `standard-4x4-target-16384`
- **Strict Win Condition:** Reach a tile with value `>= 16384` (`keepPlayingAfterWin = true` so the upstream `2048` milestone does not halt play). Runs that end in game over or hit the move budget (`20000`) without a `16384` tile are honestly recorded with `solved: false`.
- **Seeds:** `42` and `99` (seeded Mulberry32 PRNG replacing `Math.random()` inside each isolated Node `vm` context).
- **Solver (`expectimax_d5_bitboard_tt`):**
  - Native C engine (`solver.c`) compiled with `cc -O3 -march=native -lm` (auto-rebuilt by `run_and_verify.js` if missing or stale), communicating board hex states and move decisions with Node `vm` over stdin/stdout.
  - Deterministic adaptive depth-5 Expectimax: searches **depth 5** (`max -> chance` x5 -> `eval`) when `empty_cells <= 5`, and adapts to **depth 4** when `empty_cells >= 6`.
  - Uniform cumulative-probability pruning cutoff: `CPROB_THRESH = 0.0001` (`1e-4`).
  - 64-bit `uint64_t` bitboard (4-bit tile exponents `0..15`, covering up to `32768`) with 65,536-entry row lookup tables (`MOVE_LEFT`, `MOVE_RIGHT`, `ROW_EMPTY`, `ROW_HEUR`) and bit-trick `transpose64`.
  - Open-addressed 4,194,304-entry (`2^22`) generation-stamped transposition table keyed on the 64-bit board + search depth, cleared via generation counter per move for 100% determinism across runs.
  - Fast `eval_board`: `nneonneo/2048-ai`-style row + column lookup (`empty=270`, `merges=700`, `monotonicity^4=-47`, `sum^3.5=-11`, `lost_penalty=200000`) plus rotation-invariant corner bonus (`50 * maxRank^2`).
- **Verification:** Every run is replayed from scratch on two independent fresh Node `vm` contexts via `replayTape()`; both runs must agree on `stateHash`, `score`, `max_tile`, `empty_cells`, `over`, and `won`.

## Verified Results (vs `ext_2048_expectimax_d4_s99` dual-8192 baseline)

| Seed | `d4_s99` (baseline) | `d5` (adaptive d5/d4, `cprob=1e-4`, 4M TT) | Moves (`d5`/`d4`) | Nodes/s | Elapsed | Determinism Hash |
| --- | --- | --- | --- | --- | --- | --- |
| `42` | `8192 / 96,908` | **`16384 / 209,968` (`solved=true`)** | `7,439` (`7,064`/`375`) | `91,692,267` | `22.6074s` | `sha256:ac4cc703b6274704c1dd8e773f9534c995c8c63badb23e2d59f92b586136048e` |
| `99` | `8192 / 97,068` | **`16384 / 210,064` (`solved=true`)** | `7,459` (`7,031`/`428`) | `78,306,471` | `26.0015s` | `sha256:f4251d76a1fdace2a57c006fa8dc5fe14c42e4915090af02d9763dabdc27a450` |
