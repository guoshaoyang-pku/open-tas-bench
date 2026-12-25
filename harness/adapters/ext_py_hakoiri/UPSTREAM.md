# Upstream Attribution — `ext_py_hakoiri`

- **Repository**: `tarohs/hakoiri` (https://github.com/tarohs/hakoiri)
- **Commit SHA**: `50909f33ef29f935146b9c1a4fb287b0c64bfb4d`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2025 SASAKI, Taroh)
- **Engine**: Pure Python 3 stdlib (`upstream/hakocom.py`, `upstream/readpuzzle.py`, unmodified)
- **Puzzle Corpus**: `upstream/puzzles/*.xml` (23 Klotski / sliding-block XML definitions; 22 parse cleanly, `shougi.xml` has an upstream XML error)
- **Metric**: `move_count (minimize single-unit slides to goal)` (`higher_is_better: false`)
- **Solvers**:
  - Baseline: `baseline_greedy_manhattan` (deterministic Greedy Best-First Search on goal-piece Manhattan distance, budget `max_expanded=25000`)
  - Optimal: `tas_bfs_symmetry_optimal` (exact BFS using unmodified upstream `hashcolist` piece-class + mirror symmetry hashing; guaranteed globally optimal `move_count`)
- **Verification**: All 16 replays (8 puzzles x 2 policies) were generated, step-by-step verified against unmodified upstream `readxml`, `createbmx`, `drawerasebmx`, `collidep`, `hashcolist`, and `isgoal`, and double-run verified for 100% deterministic `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU).
