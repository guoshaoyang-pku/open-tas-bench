# Upstream Metadata — `ext_c_sakib_connect4`

- **Repository:** `https://github.com/Sakib62/Connect-Four`
- **Commit SHA:** `2e5b8ac4410b` (`2e5b8ac4410be7d3902670174076418311b93c2a`)
- **License:** MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language / Toolchain:** C (`gcc 11.4.0`, `-O2 -Wall -Wextra`, headless unity build shim)
- **Batch 68 Smoke Status:** `PASS_CORE` (adapter `ext_c_sakib_connect4`)

## Deterministic Adaptation Notes

Upstream `Sakib62/Connect-Four` implements a 6×7 array-based Connect Four game (`Connect4.c`) with `init_board()`, `check(board)`, and a recursive `minimax()` routine.

- `driver.c` is a headless unity-build shim that `#include`s the exact upstream `Connect4.c` without modifying upstream files, renaming `main` to `upstream_connect4_main` and neutralizing `system()` via preprocessor macros for headless Linux compilation.
- No randomness, wall-clock calls, or external files are used during move selection or game execution.
- Both agents play as Player 1 (`'O'`) on standard 7×6 Connect Four from 8 deterministic opening sequences against a fixed deterministic opponent (`opp_tactical_1ply`):
  - **Baseline (`sakib_c4_baseline_depth1`)**: Shallow depth-1 search (takes immediate wins, otherwise scores each legal column with a 1-ply check for immediate opponent reply wins using upstream `check(board)`, left-to-right tiebreak `0..6`).
  - **TAS Solver (`sakib_c4_tas_solver`)**: Negamax alpha-beta search solver (depth 7) using upstream `check(board)` for terminal win/draw detection, center-out column ordering `{3, 2, 4, 1, 5, 0, 6}`, and a deterministic 4-cell window heuristic at leaf nodes, preferring shortest forced wins and delaying any forced losses.
