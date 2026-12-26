# Upstream Attribution: `totte174/minesolve`

- **Repository**: https://github.com/totte174/minesolve
- **Commit SHA**: `ac5230347bced21b02b2480665ca4e5efe277120`
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Author**: Tobias Olsson (`totte174`)
- **Language**: C (zero external dependencies beyond standard C library and `-lm`)

## Adapter Integration Notes

- `upstream/` contains the unmodified core library (`include/`, `src/lib/`), CLI (`src/cli/`), build files, `LICENSE`, and `README.md`.
- `driver.c` links directly against the unmodified `upstream/src/lib/*.c` sources and invokes the public API (`ms_board_init`, `ms_solve`, `get_adjacent`).
- Zero `rand()`, `srand()`, `clock()`, or wall-clock calls exist in `upstream/src/lib/` or `driver.c`.
- Board generation uses a deterministic `splitmix64` PRNG seeded per level with a safe 3×3 opening around the first click `(start_r, start_c)` so both policies face the exact same initial revealed state.
- **Policies**:
  - `baseline_local_rules`: Local single-cell rules (flag all-mine neighbors, reveal lowest row-major all-safe neighbor, deterministic lowest row-major fallback guess when stalled).
  - `minesolve_csp_d2`: Unmodified upstream `ms_solve(&board, 2, &res, p_out)` CSP/probability lookahead solver (operating strictly on revealed hints with `mines[]` zeroed; falls back to depth-1 `ms_solve` only if computational limit is hit).
- All episodes play to completion and record honest `solved` (`true` if all safe cells revealed, `false` if a mine is hit).
