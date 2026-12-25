# Upstream Attribution — `ext_py_peg_solitaire`

- **Repository**: `canmayda17/PegSolitaireSolver` (https://github.com/canmayda17/PegSolitaireSolver)
- **Commit SHA**: `bab4db6ae3cdb265e6fff935a9159875dc400e2f`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2026 Şükrü Can Mayda)
- **Engine**: Pure Python 3 stdlib (`upstream/utils.py`, unmodified; Version A center-hole `17` target)
- **Excluded Files**: `d_dfs_random.py` (RNG, strictly excluded), `cse4082_assignment1_report.pdf` (report artifact)
- **Metric**: `final_pegs_remaining (minimize remaining pegs; 1 in center = solved)` (`higher_is_better: false`)
- **Solvers**:
  - Baseline: `baseline_dfs_canonical` (exact upstream `b_dfs.py` LIFO canonical move order, deterministic `max_expanded=50000` budget)
  - Optimal TAS: `tas_d4_pagoda_dfs` (D4 dihedral symmetry canonicalization + verified 5-hole BCG pagoda function + mod-3 diagonal parity invariants + center-weighted move ordering matching `e_heuristic_dfs.py`)
- **Board Suite**: 8 curated deterministic 33-hole English cross boards spanning 6 to 32 pegs (depths 5 to 31), including classic Plus, Fireplace, Pyramid, midgame/opening snapshots derived from the canonical English Cross, and the full 32-peg English Cross.
- **Verification**: All 16 replays (8 boards x 2 policies) were generated and double-run verified for 100% deterministic `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/peg_solitaire_work` cleaned after run). Step-by-step legality and final peg count verified against unmodified upstream `utils.py`.
