# Upstream Attribution — `ext_py_kakuro_panpapag`

- **Repository**: `PanPapag/Kakuro` (https://github.com/PanPapag/Kakuro)
- **Commit SHA**: `375ccf75cc5b40c7d2d6a2711a2baaff571d58d5`
- **License**: MIT (`UPSTREAM_LICENSE`, Copyright (c) 2019 Pantelis Papageorgiou)
- **Engine**: Pure Python 3 stdlib (`upstream/kakuro.py`, `upstream/puzzles.py`, `upstream/csp.py`, `upstream/grid.py`, `upstream/search.py`, `upstream/utils.py`, unmodified)
- **Upstream Note**: Upstream `Kakuro.get_neighbors()` only connects immediately adjacent cells rather than all cells in a run, and upstream `csp.py` uses `argmin_random_tie`. The adapter uses upstream `Kakuro` to parse variables and run-sum clues, replaces tie-breaking with deterministic ordering, and independently enforces full-run distinctness and exact clue sums when validating solutions.
- **Metric**: `kakuro_score (solved_bonus=+100000, +100*filled_cells, -min(assigns,99999))` (`higher_is_better: true`)
- **Solvers**:
  - Baseline: `baseline_bt_bounded` (deterministic row-major backtracking with ascending domain 1..9, full-run distinctness & partial-sum bounds, `max_assigns=15000`)
  - Optimal TAS: `tas_csp_mac` (deterministic subset-sum run filtering, iterative tuple-support AC propagation to fixed point, MRV + degree + `(row, col)` tie-breaking, deterministic ascending value ordering)
- **Puzzle Suite**: 8 deterministic Kakuro puzzles spanning 4x4 to 12x10 (3 upstream puzzles: `easy_5x5`, `intermediate_7x7`, `hard_12x10`; 5 curated puzzles derived from valid solved grids: `mini_4x4`, `cross_5x5`, `stairs_6x6`, `diamond_7x7`, `blocks_8x8`).
- **Verification**: All 16 replays (8 puzzles x 2 policies) were generated and double-run verified for 100% deterministic `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/kakuro_panpapag_work` cleaned after run). Baseline solved 5/8; TAS solved 8/8.
