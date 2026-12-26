# Upstream Attribution — `ext_py_sunfish`

- **Repository**: `thomasahle/sunfish` (https://github.com/thomasahle/sunfish)
- **Commit SHA**: `e396948acbd80cdcbad3dccfb07e878fba9df8f4`
- **License**: GPL-3.0 (`upstream/LICENSE.md`, GNU General Public License v3)
- **Engine**: Unmodified pure-Python `upstream/sunfish.py` (zero external dependencies). Fixed-depth MTD-bi search disables wall-clock cutoffs (`deadline = 1 << 63`, `soft = 1 << 63`) for strict determinism.
- **Metric**: `centipawn_outcome_score (win: 10000+material_margin-plies, draw: material_margin, loss: -10000+material_margin+plies)` (`higher_is_better: true`)
- **Fixed Opponent**: `sunfish_mtd_d2` (Black, fixed-depth 2 MTD-bi search on unmodified `sunfish.Searcher`)
- **Policies (Agent = White)**:
  - Baseline: `baseline_mtd_d1` (depth 1 MTD-bi search)
  - TAS Solver: `tas_mtd_d3` (depth 3 MTD-bi search)
- **Seeds (8 curated openings)**: `open_italian`, `open_sicilian`, `open_qgd`, `open_ruy_lopez`, `open_french`, `open_caro_kann`, `open_kings_indian`, `open_scandinavian` (`max_plies=120`).
- **Verification**: All 16 replays (8 seeds × 2 policies) were executed and double-run verified for identical `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, `frames_or_moves`, and `solved` on `pro5kvrdma2` (`nice -n 10`, zero GPU, `/dev/shm/sunfish_tas` cleaned afterward; temporary Mac clone cleaned afterward). Top-level `solved` matches `extra.solved` on every replay.
- **Results**: Baseline 2W / 5D / 1L (avg score +743.75, avg plies 81.5, avg agent nodes 13,405.8); TAS Solver 5W / 3D / 0L (avg score +7,297.88, avg plies 89.75, avg agent nodes 112,765.0).
