# Upstream Attribution — `ext_py_futoshiki`

- **Repository**: `eug/futoshiki` (https://github.com/eug/futoshiki)
- **Commit SHA**: `bffc84c8b7c6b859f4eafa1d771bc3d842389915`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2018 Eugênio Cabral)
- **Upstream Smoke Notes**: Pure stdlib Python 3 (`futoshiki.py`, `backtracking.py`, `constraint.py`, `heuristics.py`), zero DOM, zero external dependencies. Optional `rdv` heuristic uses `random.shuffle` (never invoked by this adapter). Default instance `0` in `input/futoshiki_all.txt` is unsatisfiable; smoke test timed out under `dla` (`dont_look_ahead`).
- **Metric**: `nodes_expanded (CSP assignments attempted; lower is better)` (`higher_is_better: false`, `node_budget: 25000`)
- **Policies**:
  - Baseline: `baseline_fuv_odv_fwc` (unmodified upstream `Backtracking` with `first_unassigned_var` + `ordered_domain_values` + `forward_checking`)
  - TAS Solver: `tas_mrvd_ac3_chain` (deterministic MRV with max-degree tie-break + AC-3 / inequality-chain bound propagation + hidden singles + backtracking)
- **Verification**: 8 curated diverse puzzles from unmodified `upstream/input/futoshiki_all.txt` (4×4, 5×5, 6×6, 7×7, 8×8, 9×9) × 2 policies = 16 runs. Every solution is verified against every unmodified `constraint.Binary` and `constraint.Unary` constraint parsed by `upstream/futoshiki.py:read_file`. Double-run verified on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/futoshiki_work` cleaned afterward). Top-level `solved` is propagated into `extra.solved` on every replay.
