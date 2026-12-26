# Upstream Metadata — `ext_c_four_the_win`

- **Repository:** `https://github.com/TheTrustedComputer/Four-The-Win`
- **Commit SHA:** `cf11cba968a3`
- **License:** MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language / Toolchain:** C (`gcc 11.4.0`, `-O2 -Wall -Wextra`, unity build shim)
- **Batch 67 Smoke Status:** `PASS_WITH_SHIM` (adapter `ext_c_four_the_win`)

## Deterministic Adaptation Notes

Upstream `TheTrustedComputer/Four-The-Win` implements a 64-bit bitboard Connect Four engine and negamax alpha-beta solver with transposition tables and static center-out move ordering (`connectfour.c`, `alphabeta.c`, `transpositiontable.c`, `largeboard.c`, `result.c`, `book.c`).

- `main.c` is replaced by `driver.c`, a headless unity-build shim that `#include`s the exact upstream C source files without altering upstream game or search logic.
- No randomness, wall-clock calls, or external opening book files are used during move selection or game execution.
- Before each search invocation, the global transposition table (`table`) is reset via `TranspositionTable_reset(&table)` (with fixed prime table size `1048573` entries) and `nodes` is zeroed, ensuring strict single-run determinism across repeated executions.
- Both agents play as Player 1 (`Yellow`, `X`) on standard 7×6 Connect Four (`NORMAL_VARIANT`) from 8 deterministic opening sequences against a fixed deterministic opponent (`opp_tactical_1ply`):
  - **Baseline (`ftw_baseline_depth1`)**: Shallow depth-1 search (takes immediate wins, otherwise calls upstream `AlphaBeta_negamax_normal(cf, 1, -PLAYER_WIN, PLAYER_WIN)` for each legal drop with left-to-right column tiebreak `0..6`).
  - **TAS Solver (`ftw_tas_solver`)**: Deeper alpha-beta search using upstream `AlphaBeta_negamax_normal` iteratively across depths `{1, 3, 5, 7, 9}` (center-out `moveOrder` tiebreak), selecting the highest-scoring legal move and preferring the shortest forced win / delaying any forced loss.
