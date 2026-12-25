# Upstream Attribution — `ext_py_klotski_solver`

- **Repository**: `zFa3/KlotskiSolver` (https://github.com/zFa3/KlotskiSolver)
- **Commit SHA**: `f9dbb4c06b91512d1e7a29607452c8628218d566`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2025 Jayden)
- **Engine**: Pure Python 3 stdlib (`upstream/src/KlotskiV1.1.4.py`, 285 lines, unmodified)
- **Board Corpus**: `upstream/src/Custom Positions.txt` (unmodified)
- **Metric**: `move_count (minimize single-unit slides to exit)` (`higher_is_better: false`)
- **Solvers**:
  - Baseline: `baseline_greedy_manhattan` (deterministic Greedy Best-First Search on General Manhattan distance to `(3, 1)`, budget `max_expanded=25000`)
  - Optimal: `tas_bfs_canonical_optimal` (exact BFS with horizontal left-right mirror canonicalization; guaranteed globally optimal `move_count`)
- **Verification**: All 16 replays (8 boards x 2 policies) were generated, step-by-step validated against unmodified upstream `legal_moves`, `playMove`, `drawShadow`, and `isWon`, and double-run verified for 100% deterministic `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU).
