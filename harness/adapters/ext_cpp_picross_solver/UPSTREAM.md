# Upstream Metadata: `ext_cpp_picross_solver`

- **Repository**: https://github.com/pierre-dejoue/picross-solver
- **License**: MIT (`LICENSE`)
- **Commit SHA**: `0fe617a69ef8e7c7a0781f34809740b17145e6d3`
- **Language**: C++17 (zero-dependency core `src/picross` + `src/stdutils` + text/non/nin IO from `src/utils`)
- **Genre**: Picross / Nonogram logic puzzle solver & validator
- **Batch 57 Status**: `PASS_CORE`
- **Determinism**: Zero `Math.random`, zero `rand()`, deterministic line reduction, probing, and branching order. `std::chrono` used only for wall-clock timing/abort timeout (never affects action trace or state).
- **Build Notes**: Compiled on `pro5kvrdma2` with `nice -n 10 g++ -std=c++17 -O2` using minimal shim headers (`include_shim/picross_solver_version.h`, `include_shim/project_defines.h`) and a headless stub for optional PBM bitmap IO (`bitmap_io_stub.cpp`).

## Solver Modes

1. `baseline_line_solver`: Upstream `picross::get_line_solver()` — pure iterative line-constraint propagation with zero branching/probing. Stops honestly at `NOT_LINE_SOLVABLE` with partial grid when guessing is required.
2. `tas_ref_solver`: Upstream `picross::get_ref_solver()` — full deterministic constraint propagation + probing + branching search. Every completed grid is verified via upstream `picross::is_solution(input_grid, output_grid)`.

## Curated Puzzles (8 total, spanning 5×10 to 30×30)

1. `webpbn_00001_dancer` (`inputs/webpbn/webpbn-00001-dancer.non`, 5×10)
2. `note_nin` (`inputs/note.nin`, 6×6)
3. `nonograms_org_39143_e_t` (`inputs/nonograms_org/nonograms-org-39143-e-t.non`, 15×9)
4. `webpbn_00023_edge` (`inputs/webpbn/webpbn-00023-edge.non`, 10×11)
5. `picross_ds_fish` (`inputs/picross_ds/Picross-Normal-11-G-Fish.txt`, 22×20)
6. `webpbn_02413_smoke` (`inputs/webpbn/webpbn-02413-smoke.non`, 20×20)
7. `jwilk_091_owl` (`inputs/jwilk/jwilk-091-owl.non`, 25×25)
8. `jwilk_120_bubble_cat` (`inputs/jwilk/jwilk-120-bubble-cat.non`, 30×30)
