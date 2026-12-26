# Upstream Metadata: `ext_py_ultimate_tictactoe`

- **Repository:** https://github.com/jbradberry/ultimate_tictactoe
- **Commit SHA:** `af1146f55a55f57d7f0f0f052f5e42edf3e1c46c`
- **License:** MIT (`Copyright (c) 2014 Jeff Bradberry`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib only, zero third-party/GUI/numpy dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 67 (`PASS_CORE`)
- **Vendored Files:** `upstream/t3/__init__.py`, `upstream/t3/board.py` (unmodified verbatim copies)
- **Adapter Integration:** Directly imports and executes upstream `t3.board.Board` across 8 deterministic Ultimate Tic-Tac-Toe opening positions (Player 1 `X` agent vs fixed deterministic Player 2 `O` depth-2 alpha-beta opponent).
- **Policies Compared:**
  - `baseline`: `baseline_greedy_depth1` — deterministic 1-ply greedy evaluator (immediate heuristic scoring with no multi-ply lookahead).
  - `tas_solver`: `tas_alphabeta_depth4` — deterministic depth-4 alpha-beta negamax solver with transposition table, strategic meta/sub-board threat evaluation, free-move control penalty, and deterministic move ordering (caps depth to 3 on wide free moves for bounded runtime).
