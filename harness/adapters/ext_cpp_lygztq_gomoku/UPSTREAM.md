# Upstream Metadata — `ext_cpp_lygztq_gomoku`

- **Repository:** `https://github.com/lygztq/gomoku`
- **Commit SHA:** `c833d4234291b9518a9fc2e6893a1380d927261a`
- **License:** MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language / Toolchain:** C++14 / Python (`g++ 11.4.0`, `-O2 -include stdexcept`)
- **Batch 62 Smoke Status:** `PASS_WITH_SHIM` (adapter `ext_cpp_lygztq_gomoku`)

## Deterministic Adaptation Notes

Upstream `lygztq/gomoku` provides a C++ Gomoku board/state core (`include/cppgomoku/{board,state,common}.h`, `src/cppgomoku/{board,state,common}.cpp`) alongside a pure MCTS / Python wrapper.

- **Compiler Shim:** `src/cppgomoku/board.cpp` throws `std::length_error` without including `<stdexcept>`. Compiling with `-include stdexcept` on `g++ 11.4.0` resolves this cleanly with zero edits to upstream source files.
- **Bounds Safety:** Upstream `Board::checkSingleMove()` can index negative offsets when checking stones near row 0 or column 0. `driver.cpp` uses upstream `gomoku::Board` as the authoritative board state container (`play`, `undo`, `isValidMove`, `moveToLocation`, `currentPlayerColor`, `getState`, `getAvailables`) and pairs it with a bounds-checked 5-in-a-row detector and deterministic pattern evaluator.
- **Determinism:** Zero `rand()`, `std::mt19937`, or wall-clock calls in `driver.cpp` or the compiled upstream core (`board.cpp`, `state.cpp`, `common.cpp`). Only `common.cpp`'s unused `uniform_random_vector` references `<random>`.
- **Match Setup:** 9×9 Gomoku (`Board(9, 9, 5)`), 5-in-a-row. Both evaluated policies play as Black (`1`) from 8 diverse deterministic starting positions against a fixed deterministic tactical opponent (`opp_tactical_1ply`, White `0`):
  - Baseline: `gomoku_baseline_greedy_1ply` (takes immediate 5-in-a-row wins, blocks immediate opponent 5-in-a-row threats, otherwise maximizes 1-ply pattern heuristic)
  - TAS Policy: `gomoku_tas_alphabeta_d3` (depth-3 alpha-beta minimax with threat-aware candidate move ordering)
