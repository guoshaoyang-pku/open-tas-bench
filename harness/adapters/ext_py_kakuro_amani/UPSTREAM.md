# Upstream Attribution — `ext_py_kakuro_amani`

- **Repository**: `MohammadrezaAmani/Kakuro` (https://github.com/MohammadrezaAmani/Kakuro)
- **Commit SHA**: `30953fd32aaf41cb681072752f2e3d568c05313d`
- **License**: MIT (`UPSTREAM_LICENSE`, Copyright (c) 2022 Mohammadreza Amani)
- **Upstream Smoke Notes**: Pure stdlib Python 3 (`kakuro/board.py`, `kakuro/node.py`, `kakuro/config.py`, `kakuro/game.py`), zero DOM, zero external dependencies. `Game.optimize()` is a stub and `Game.test()` is a hardcoded 2×2 demo, so this adapter imports and uses upstream `Board`, `Config`, and `Node` directly (including `Board.create_board()` parsing and `Node.find()` distinct-digit combination generation).
- **Metric**: `nodes_expanded (CSP assignments attempted; lower is better)` (`higher_is_better: false`, `node_budget: 25000`)
- **Policies**:
  - Baseline: `baseline_naive_bt` (naive bounded row-major backtracking over white cells, digits 1–9 ascending, with local duplicate and sum checks)
  - TAS Solver: `tas_csp_mrv_ac` (upstream `Node.find` combination tables + iterative arc-consistency / intersection pruning + MRV with max-degree tie-break + backtracking)
- **Verification**: 8 diverse deterministic Kakuro puzzles (3×3 through 8×8, 4 to 30 white cells, including upstream `main.py`'s 5×5 board) × 2 policies = 16 runs. Every returned solution is independently verified against all row and column clues (digits 1–9, distinct per run, exact sums). Double-run verified on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/kakuro_amani_work` cleaned afterward). Top-level `solved` is propagated into `extra.solved` on every replay.
