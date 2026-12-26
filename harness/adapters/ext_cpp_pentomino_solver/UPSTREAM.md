# Upstream Metadata: `ext_cpp_pentomino_solver`

- **Repository**: https://github.com/mlepage/pentomino-solver
- **License**: MIT (`COPYRIGHT` copied verbatim to `UPSTREAM_LICENSE`)
- **Commit SHA**: `9780fa05c56514080c6ac45c53e941d2d72494bb`
- **Language**: C++11 (zero-dependency single-file solver)
- **Genre**: Pentomino exact-cover tiling puzzle solver
- **Batch 58 Status**: `PASS_CORE`
- **Determinism**: Zero `rand()`, zero `Math.random`, zero external deps. `std::chrono` used only for wall-clock timing telemetry (excluded from action trace, state, and hashes).
- **Upstream Reuse**: `upstream_pieces.h` extracts lines 19–519 verbatim from `pentomino-solver.cpp` (`piece[][5][5]`, `pieceMin[13]`, `pieceMax[13]`, `pieceIdx[13]`, `orientMax[13]`).
- **Build Notes**: Compiled and double-run verified on `pro5kvrdma2` with `nice -n 10 g++ -std=c++11 -O2 -Wall -Wextra` inside `/dev/shm/pentomino_solver_work` (zero GPU, cleaned afterward).

## Solver Modes

1. `baseline_naive_backtrack`: Bounded piece-order backtracking (pieces `1..12` in upstream order across orientations and positions) with no mod-5 flood-fill pruning and no MRV cell selection. Node budget: `200,000`.
2. `tas_exact_cover_dlx`: Exact-cover / symmetry-broken bitmask backtracking using 64-bit occupancy masks, MRV empty-cell selection, symmetry breaking on piece 1 (`X` pentomino), and upstream mod-5 connected-component flood-fill pruning (`has_bad_component()`). Every run is independently verified in Python against `upstream_pieces.h`.

## Curated Boards (8 total, 60 playable cells each)

1. `8x8_center_hole` — 8×8 checkerboard with center 2×2 hole at `(3,3)-(4,4)` (Dana Scott 1958)
2. `8x8_corner_hole` — 8×8 checkerboard with corner 2×2 hole at `(0,0)-(1,1)`
3. `8x8_offset_hole` — 8×8 checkerboard with offset 2×2 hole at `(2,2)-(3,3)`
4. `8x8_four_corner_holes` — 8×8 checkerboard with 1×1 holes at all 4 corners
5. `8x8_checker_holes` — 8×8 checkerboard with 4 symmetric interior holes at `(2,2),(2,5),(5,2),(5,5)`
6. `6x10_rect` — Standard 6×10 pentomino rectangle
7. `5x12_rect` — Standard 5×12 pentomino rectangle
8. `4x15_rect` — Standard 4×15 pentomino rectangle
