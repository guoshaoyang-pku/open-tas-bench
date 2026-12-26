# Upstream Attribution: `raywan/tengine`

- **Repository**: https://github.com/raywan/tengine
- **Commit SHA**: `0146b3bf9e65e3b7e1976ac501f81e44d9cf1dce`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language**: C (C11)
- **Author**: Raymond Wan (2019)

## Adapter Integration Notes

- `upstream/tengine.c` and `upstream/tengine.h` are copied verbatim and unmodified from `raywan/tengine` at commit `0146b3bf9e65e3b7e1976ac501f81e44d9cf1dce`.
- Upstream `te_init_system()` hardcodes `srand(420)`. To provide diverse, portable, libc-independent deterministic 7-bag piece queues without modifying upstream files, `upstream/tengine.c` is compiled with `-Drand=te_det_rand -Dsrand=te_det_srand`, routed to a deterministic `xorshift64*` PRNG in `driver.c` seeded from each scenario's `rng_seed`.
- Starting board scenarios are loaded via the public `te_load_board()` API. Every move executes real `tengine` calls (`te_rotate_right`, `te_move_left`, `te_move_right`, `te_get_ghost`, `te_hard_drop`).
- Baseline policy (`baseline_greedy_height`): 0-ply greedy placement minimizing max stack height and holes.
- Stronger TAS policy (`tas_dellacherie_beam2`): 2-ply beam search (beam width 12) over current and next piece using Pierre-Dellacherie board features (landing height, eroded piece cells, row transitions, column transitions, holes, well sums).
- Compilation and double-run verification are offloaded to CPU-only worker `pro5kvrdma2` under `/dev/shm/tengine_tetris_work` (`nice -n 10`, zero GPU).
