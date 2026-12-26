# Upstream Metadata — `ext_cpp_marwan_connect4`

- **Repository:** `https://github.com/MarwanArafa/Connect-4`
- **Commit SHA:** `decbfa013554f2d550cca43a2e13919d43612275`
- **License:** MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language / Toolchain:** C++17 (`g++ 11.4.0`, `-O2`)
- **Batch 67 Status:** `PASS_CORE` (adapter `ext_cpp_marwan_connect4`)

## Deterministic Adaptation Notes

Upstream `MarwanArafa/Connect-4` is a single-file C++ Connect Four game and AI (`main.cpp`) featuring minimax with alpha-beta pruning, gravity-aware window evaluation, dynamic move ordering (`getOptimizedMoves`), adaptive search depth (`getAdaptiveDepth`), and an `unordered_map` transposition table (`memo`).

- Zero randomness or wall-clock dependencies are used in the engine or search; `<random>`/`<ctime>` headers are unused in the core logic.
- `driver.cpp` includes `main.cpp` verbatim via `#define main upstream_main` so all upstream board logic, evaluation heuristics, move ordering, adaptive depth, and alpha-beta search run unmodified.
- Both `initBoard()` and `memo.clear()` are called before every match so each run starts with a clean board and empty transposition table.
- Both agents play as `'O'` (upstream's maximizing AI player) from 8 deterministic odd-length openings (13–17 plies) against a fixed deterministic tactical opponent playing `'X'` (`opp_tactical_1ply`):
  - Baseline (`marwan_c4_baseline_d1`): immediate win/block check followed by upstream `minimax` at fixed depth 1.
  - TAS Solver (`marwan_c4_tas_solver_d6`): immediate win/block check followed by upstream `getAdaptiveDepth(board, 6)` + alpha-beta `minimax` with memoization.
