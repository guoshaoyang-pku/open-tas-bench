# Upstream: `gabrielecirulli/2048` (`ext_2048_hard` — Strict 4096-Tile Stress Suite)

- **Repository:** https://github.com/gabrielecirulli/2048
- **Pinned Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License:** MIT License (Copyright (c) 2014 Gabriele Cirulli)
- **Local Checkout Reused (read-only):** `/tmp/open-tas-ext-batch2/2048`
- **Adapter Reused (read-only):** `harness/adapters/ext_2048/adapter.js`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/tile.js`
  - `js/grid.js`
  - `js/game_manager.js`

## Hard Target & Determinism Contract

- **Level ID:** `standard-4x4-target-4096`
- **Strict Win Condition:** Reach a tile with value `>= 4096` (`keepPlayingAfterWin = true` so the upstream `2048` milestone does not halt play). Runs that end in game over or hit the move budget (`20000`) without a `4096` tile are honestly recorded with `solved: false`.
- **Seeds:** `42` and `99` (seeded Mulberry32 PRNG replacing `Math.random()` inside each isolated Node `vm` context).
- **Policies:**
  - `baseline_cyclic` (`baseline`): deterministic cyclic fixed-order move schedule `["D", "R", "L", "U"]`, choosing the first legal direction from the rotating cursor.
  - `expectimax_snake_d1` (`solver`): lightweight depth-1 Expectimax (1-ply max over legal moves, exact chance expectation over empty cells with 0.9×2 + 0.1×4, snake-weight corner + empty-cell + smoothness heuristic).
- **Verification:** Every run is replayed from scratch on two independent fresh Node `vm` contexts; both runs must agree on `stateHash`, `score`, `max_tile`, `over`, and `won`.
