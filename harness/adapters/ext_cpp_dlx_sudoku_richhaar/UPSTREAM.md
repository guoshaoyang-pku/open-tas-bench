# Upstream Provenance — `ext_cpp_dlx_sudoku_richhaar`

- **Repository:** `https://github.com/richhaar/dancing-links-sudoku`
- **Commit SHA:** `e664773fbb638f0a8001861253670f2f1ae0fc30` (`e664773fbb63`)
- **Author:** Richard Haar (2022)
- **License:** MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language:** C++ (Algorithm X with Dancing Links exact cover solver for 9×9 Sudoku)
- **Build Shim (GCC 11):** Upstream `Sudoku.h` uses `std::array` and `int32_t` without explicitly including `<array>` and `<cstdint>`. Compile with `-std=c++17 -O2 -include array -include cstdint`.
- **Policies:**
  - `baseline_naive_backtrack_bounded`: Row-major naive backtracking (tries digits 1–9 in the first empty cell) with a deterministic node budget (`max_nodes = 150000`).
  - `tas_upstream_dlx`: Upstream `richhaar/dancing-links-sudoku` Algorithm X DLX solver with MRV column selection, minimally instrumented for read-only search/cover counters and decision-order trace capture.
- **Verification:** Compiled and double-run verified on `pro5kvrdma2` (`nice -n 10`, `g++ 11.4.0`, zero GPU, workdir `/dev/shm/dlx_sudoku_richhaar_work`, cleaned after run).
