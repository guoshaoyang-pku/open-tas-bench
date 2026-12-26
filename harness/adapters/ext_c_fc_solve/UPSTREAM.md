# Upstream Attribution: `shlomif/fc-solve`

- **Repository**: https://github.com/shlomif/fc-solve
- **Commit SHA**: `26aaa12388516b6f8be82bb5d2c0a56257a012ba`
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Author**: Shlomi Fish (`shlomif`)
- **Language**: ANSI C (`fc-solve/source/`, compiled with `gcc 11.4.0` on `pro5kvrdma2`)

## Adapter Integration Notes

- `gen_headers.py` replaces `cmake` + Perl (`Path::Tiny`/`Moo`/`Template`) + `gperf` to emit the required generated headers and lookup tables (`config.h`, `fcs_back_compat.h`, `is_king.{c,h}`, `is_parent.{c,h}`, `pos_by_rank__freecell.{c,h}`, `rate_state.{c,h}`, `move_funcs_maps.{c,h}`, `prefix.h`, `board_gen_lookup1.h`, and deterministic inline `wrap_xxhash.h` FNV-1a 64-bit shim for `DO_XXH(ptr, len)`).
- Core library is built with `INDIRECT_STACK_STATES`, `FCS_FREECELL_ONLY=1`, `FCS_DISABLE_SIMPLE_SIMON=1`, `FCS_DISABLE_PATSOLVE=1`, `FCS_DISABLE_MULTI_FLARES=1`, and `FCS_STATE_STORAGE_INTERNAL_HASH` / `FCS_STACK_STORAGE_INTERNAL_HASH` against header-only `shlomif/rinutils` (MIT).
- `driver.c` links directly against the unmodified `fc-solve/source/*.c` library modules and calls only the public `freecell_solver_user_*` C API.
- Deals are generated deterministically using the exact Microsoft FreeCell LCG formula (verified byte-for-byte against upstream `t/t/delta-states-fcc-fingerprint-perl.t` deal #1).
- **Policies**:
  - `baseline_dfs_cap500`: `FCS_METHOD_SOFT_DFS`, `iter_limit = 500`, `tests_order = "0123456789"`, no solution optimization.
  - `tas_astar_opt`: `FCS_METHOD_A_STAR`, `iter_limit = 500000`, `tests_order = "0123467589"`, `optimize = 1`, upstream `Presets/presets/video-editing.sh` A* weights `(300, 1500, 0, 2, 60000, 0)`.
- Deal `#11982` is honestly proven `unsolvable` (`solved: false`) by `tas_astar_opt` in 35,265 iterations.
