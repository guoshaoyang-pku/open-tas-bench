# Upstream Source: Merzlikin-Matvey/chess

- **Repository:** https://github.com/Merzlikin-Matvey/chess
- **Commit:** `93403c4f5bf2ae47bb01f6ff716964b1aa7533fd`
- **License:** MIT (`UPSTREAM_LICENSE`, verbatim copy of `LICENSE.txt`)
- **Language:** C++20 (compiled with `g++ 11.4.0 -std=c++20 -O2 -DNDEBUG -fconstexpr-ops-limit=2147483647 -fconstexpr-loop-limit=2147483647`)
- **Game:** Bitboard chess engine (`chess::Board` and `chess::engine::AI` in `include/chess-lib.hpp`).
- **Build Shim:** Excluded `src/uci.cpp` (not needed for headless deterministic simulation; avoids missing `<ctime>` include on GCC). Compiled `driver.cpp` directly with all other `src/**/*.cpp` files, bypassing the CMake/Conan/GTest wrapper.
- **Opening Scenarios:** 8 deterministic standard White-to-move chess openings (`open_01_startpos` through `open_08_english`).
- **Agents:**
  - `baseline` (`baseline_alphabeta_d1_cpp20`): plays White using upstream `chess::engine::AI(1, 1, 4)` (depth-1 search).
  - `tas_solver` (`tas_alphabeta_d{D}_cpp20`): plays White using upstream `chess::engine::AI(1, D, 16)` (deeper iterative-deepening alpha-beta search with transposition table, quiescence search, null-move pruning, LMR, and MVV-LVA move ordering).
  - Fixed opponent (Black): deterministic upstream `chess::engine::AI(1, 2, 8)` (depth-2 alpha-beta search).
- **Note:** `board.get_legal_moves()` is refreshed immediately before `board.move(mv)` because `AI::search(board)` mutates `board.legal_moves` during recursion. Stalemate is distinguished from checkmate via `board.is_check()` when no legal moves remain.
