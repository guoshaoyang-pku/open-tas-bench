# Upstream Provenance — `ext_cpp_seng_sudoku`

- **Repository:** `https://github.com/Seng3694/SudokuSolver`
- **Commit SHA:** `cf896c8ac09e9ab831fcf06b478afca78999b2ee` (`cf896c8ac09e`)
- **Author:** Seng (2018)
- **License:** MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language:** C++14 (row/column/box constraint-checked backtracking solver for 9×9 Sudoku)
- **Build Command:** `g++ -std=c++14 -O2 -I<work_dir>/engine/include <work_dir>/engine/src/Board.cpp <work_dir>/engine/src/SolveResult.cpp driver.cpp -o seng_sudoku_driver`
- **Policies:**
  - `baseline`: Bounded row-major naive backtracking (digits 1–9 in the first empty cell) with a deterministic node budget (`max_nodes = 50000`).
  - `tas_solver`: Upstream `Seng3694/SudokuSolver` (`Board::solve()`), invoked on a build-time read-only instrumented copy (adds a getter to inspect the solved grid and records winning-path decision actions without altering search order or logic).
- **Puzzles:** 8 diverse solvable 9×9 Sudoku grids including all 4 solvable upstream fixtures from `content/sudokus/` (`easy.txt`, `hard.txt`, `world_hardest.txt`, `anti_backtracking.txt`) plus 4 standard benchmark puzzles spanning medium, hard, and expert tiers.
- **Verification:** Compiled and double-run verified on `pro5kvrdma2` (`nice -n 10`, `g++ 11.4.0`, zero GPU, workdir `/dev/shm/seng_sudoku_tas`, cleaned after run).
