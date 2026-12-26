# Upstream Attribution: `Noa-aoN/reversi-c`

- **Repository**: https://github.com/Noa-aoN/reversi-c
- **Commit SHA**: `0be3a27d23efe91552ff48fa9d3a232e9523883d`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language**: C11
- **Author**: `Noa-aoN` (2026)

## Adapter Integration Notes

- `upstream/include/` and `upstream/src/` (excluding `src/cli/`) are copied unmodified from `Noa-aoN/reversi-c` at commit `0be3a27d23efe91552ff48fa9d3a232e9523883d`.
- `driver.c` is a standalone C11 CLI harness that links against the unmodified upstream library sources (`bitboard.c`, `board.c`, `eval.c`, `movegen.c`, `perft.c`, `player.c`, `search.c`, `tt.c`) with zero edits to upstream files.
- To guarantee bit-exact determinism independent of host CPU speed or call ordering, `driver.c` calls `rv_search_clear_tt()` before each search invocation and uses fixed-depth `rv_search()` (no wall-clock deadline).
- Baseline policy (`baseline_greedy`) uses unmodified `rv_pick_greedy()`; stronger TAS policy (`tas_alphabeta_d5`) uses unmodified `rv_search()` at depth 5 with mobility+corner+X/C/A/B evaluation; fixed opponent (`fixed_opp_d2`) uses unmodified `rv_search()` at depth 2.
- Compilation and double-run verification are offloaded to CPU-only worker `pro5kvrdma2` under `/dev/shm/reversi_c_work` (`nice -n 10`, zero GPU).
