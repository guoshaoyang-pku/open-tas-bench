# Upstream Metadata: `ext_py_ctkano_tictactoe`

- **Repository:** https://github.com/ctkano/TicTacToe
- **Commit SHA:** `de7237005dc4a0275216df194060d0c41d714098`
- **License:** MIT (`Copyright (c) 2021 Cleyton Kano`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3.10+ (stdlib only, uses `match`/`case` in `marks.py`, zero third-party dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 69 (`PASS_CORE`)
- **Vendored Files:** `upstream/src/` (unmodified verbatim copy of upstream `src/` package)
- **Adapter Integration:** Directly imports and executes upstream `Board_Base`, `Free_Fields`, `Marks`, `Winning_Criteria`, and `Winning_Message` across 8 distinct deterministic Tic-Tac-Toe opening states (Player `X` agent vs fixed deterministic Player `O` opponent).
- **Fixed Opponent (`O`):** Deterministic tactical opponent that takes an immediate win, blocks an immediate threat, and otherwise selects the first open cell in row-major order `(0, 0) -> (2, 2)`.
- **Policies Compared:**
  - `baseline`: `baseline_greedy_1ply` — deterministic 1-ply greedy heuristic (takes immediate win if available, otherwise selects the first open cell in a fixed edge-first order without blocking or lookahead).
  - `tas_solver`: `tas_minimax_exact` — deterministic full-depth exact minimax solver with alpha-beta pruning (prefers fastest forced win, then draw, then slowest loss; tie-breaks deterministically by `(row, col)`).
