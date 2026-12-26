# Upstream Provenance — `ext_cpp_pkprajapati_sudoku`

- **Repository:** `https://github.com/pkprajapati7402/Sudoku-Solver`
- **Commit SHA:** `4aae7499ae3010d95198b43159c9111f7b323aa9` (`4aae7499ae30`)
- **Author:** Prince (2024)
- **License:** MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language:** C++ (9×9 Sudoku exact backtracking solver in `sudoku-solver.cpp`)
- **Compile Flags (GCC 11):** `-std=c++17 -O2`
- **Policies:**
  - `baseline_naive_backtrack_bounded`: Row-major naive backtracking (digits 1–9 in first empty cell) with a deterministic node budget (`max_nodes = 10000`).
  - `tas_upstream_exact`: Upstream `pkprajapati7402/Sudoku-Solver` exact backtracking solver (`solveSudoku`) running unbounded, minimally instrumented with read-only search/isSafe/backtrack counters and decision-order trace capture.
- **Verification:** Compiled and double-run verified on `pro5kvrdma2` (`nice -n 10`, `g++ 11.4.0`, zero GPU, workdir `/dev/shm/pk_sudoku_tas`, cleaned after run).
