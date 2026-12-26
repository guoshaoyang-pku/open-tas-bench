# ext_py_aschmied_klotski

open-tas-bench adapter wrapping the pure-stdlib Python Klotski solver **`aschmied/klotski-solver`**.

## Upstream Metadata
- **Repository**: https://github.com/aschmied/klotski-solver
- **Commit SHA**: `c9f1e3c55036ffff6c519d7d2bf8bcca19b0c7d4`
- **License**: BSD-2-Clause (`vendor/LICENSE`)
- **Runtime**: Pure Python 3 standard library (0 RNG, 0 DOM, 0 external deps)

## Benchmark Setup
- **8 curated 4x5 Klotski / sliding-block puzzles** across `easy`, `medium`, `hard`, and `expert` tiers (including the exact upstream `klotski.board.initial_board()`).
- **Baseline (`baseline_greedy_dfs`)**: Deterministic bounded depth-first search (max 20,000 nodes, depth 180) with greedy Manhattan goal-distance move ordering. Unsolved runs honestly report `status: "budget_exceeded"` and `solved: false`.
- **TAS Optimal (`tas_opt_bfs_mirror`)**: Deterministic breadth-first search with shape-canonical + horizontal-mirror deduplication guaranteeing the minimum single-cell move sequence.
- **Metric**: `moves_to_solve` (`higher_is_better: false`). Every replay propagates top-level `solved` into `extra.solved` and passes independent double-run determinism verification (`determinism_hash`, `actions_sha256`, `state_sha256`).

## Usage
```bash
python3 cli.py --out-dir /dev/shm/aschmied_klotski_work/runs --summary /dev/shm/aschmied_klotski_work/summary.json
```
