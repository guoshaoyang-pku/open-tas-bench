# Upstream Metadata: `ext_cpp_sokoban_amanekai`

- **Upstream Repository:** `https://github.com/AmaneKai/sokoban-solver`
- **Commit SHA:** `3259709e92481386f7f5cba99cb5350255b400ce` (short: `3259709e9248`)
- **Language:** C++20 / C11 / TypeScript
- **License:** MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Copyright:** `Copyright (c) 2026 Amane Kai`
- **Genre:** Sokoban puzzle solver (`solvers/classic/`)
- **Batch Source:** `external_smoke_batch61.{json,md}` (`PASS_WITH_SHIM`, rank 9)

## Adaptation Notes

- Note: An earlier adapter `ext_cpp_amanekai_sokoban` (Batch 43 #4) targets the same upstream repo/commit using upstream `maps/` collections. This adapter (`ext_cpp_sokoban_amanekai`) is isolated under its own directory and run prefix, compiles the headless `solvers/classic/` C solver directly, and evaluates 8 self-contained original deterministic puzzles (no upstream `maps/` files bundled).
- **Deterministic shim:** Upstream `solvers/classic/src/solver.c` spawns an 8-thread portfolio (`#define NUM_THREADS 8`) racing to write `best_solution` via `atomic_compare_exchange_strong`. To guarantee 100% deterministic single-thread execution and polite CPU usage, the build patches `#define NUM_THREADS 8` to `#define NUM_THREADS 1` in the isolated build directory under `/dev/shm/sokoban_amanekai_work`.
- **Policies compared:**
  - `baseline_bfs_no_prune`: clean bounded plain BFS without deadlock pruning or heuristic, deterministic direction order (`u, d, l, r`), strict node budget (`--node-limit 20000`). If unsolved within budget, outputs the shortest legal prefix reaching the highest number of boxes on goals and records `solved: false`.
  - `tas_classic_solver`: upstream headless `solvers/classic/` solver (single-thread deterministic shim).
- **Primary metric:** `moves_to_solve` (`higher_is_better: false`). When unsolved, `final_score` records the move count of the best valid prefix reached (with honest `solved: false` in both top-level `solved` and `extra.solved`).
- **Action encoding:** canonical Sokoban LURD moves (`u`/`d`/`l`/`r` for walk, `U`/`D`/`L`/`R` for push).
- **Hashes:** `sha256:`-prefixed `determinism_hash`, `actions_sha256`, and `state_sha256`, all verified via double-run matching and cross-checked between independent C++ and Python simulators.
