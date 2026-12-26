# Upstream Attribution: `cadenegr/skyscrapers`

- **Repository**: https://github.com/cadenegr/skyscrapers
- **Commit SHA**: `42291ee3fe6d9ac94a8f871fb110a8bd84d6a9f0`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language**: C99 (`-Wall -Wextra -Werror -std=c99 -O2`)
- **Author**: Carlos Denegri (`cadenegr`, 2026)

## Adapter Integration Notes

- `upstream/` is copied unmodified from `cadenegr/skyscrapers/engine/` at commit `42291ee3fe6d9ac94a8f871fb110a8bd84d6a9f0`:
  - `upstream/core/include/engine.h`
  - `upstream/core/src/{engine.c,propagate.c,search.c}`
  - `upstream/puzzles/skyscrapers/{skyscrapers.h,clues.c,lines.c,parse.c}`
- `driver.c` is a standalone C99 CLI harness that compiles directly against the unmodified upstream files with zero edits to upstream code:
  - **`baseline` (`naive_backtrack_baseline`)**: Row-major recursive backtracking enforcing Latin-square row/column uniqueness and complete-line visibility checks (via upstream `visible_count`) under a fixed node budget (`250000`). Records honest `solved: false` / `budget_exceeded: true` if exhausted.
  - **`tas` (`mrv_csp_tas`)**: Unmodified upstream CSP pipeline (`apply_clue_limits` → `build_lines` → `engine_propagate` → `engine_solve`) combining clue-based domain pruning, alternating row/column candidate generation with visibility pruning, support-based arc propagation, and MRV backtracking.
- All compilation, solver execution, and double-run determinism verification run CPU-only on `pro5kvrdma2` under `/dev/shm/skyscrapers_work` (`nice -n 10`, zero GPU).
