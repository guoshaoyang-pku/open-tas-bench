# Upstream Attribution: `MichaelMackus/libroguelike`

- **Repository**: https://github.com/MichaelMackus/libroguelike
- **Commit SHA**: `5e9c0cf5c5efcb984dcf53d71585ade9f6c17ba6`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language**: C (ANSI C / C99 for pathfinding)
- **Author**: Michael H. Mackus (2024)

## Adapter Integration Notes

- `upstream/roguelike.h` is copied verbatim and unmodified from `MichaelMackus/libroguelike` at commit `5e9c0cf5c5efcb984dcf53d71585ade9f6c17ba6`.
- Uses only the core headless ANSI C / C99 single-header library (`RL_IMPLEMENTATION`), with zero `<curses.h>` or GUI dependencies (linked with `-lm` for math).
- Upstream map generation calls standard `rand()`/`srand()`. For portable, libc-independent deterministic map generation without modifying upstream files, `driver.c` is compiled with `-Drand=rl_det_rand -Dsrand=rl_det_srand`, routed to a deterministic `xorshift64*` PRNG seeded from each scenario's `rng_seed`.
- Scenarios use upstream `rl_mapgen_bsp()`, `rl_mapgen_automata()`, and `rl_mapgen_maze()` generators, plus `rl_graph_floodfill_largest_area()` and `rl_graph_create_scored()` (double-sweep Dijkstra diameter) to select guaranteed-reachable, non-trivial `(start, goal)` pairs.
- Baseline policy (`baseline_greedy_manhattan`): local cardinal greedy navigation moving to the unvisited passable neighbor minimizing Manhattan distance to the goal (terminates on local minimum / dead end).
- Stronger TAS policy (`tas_dijkstra_optimal`): optimal shortest-path navigation following upstream `rl_graph_node_lowest_neighbor()` over the goal-rooted Dijkstra map (`rl_graph_create_scored` with `rl_graph_score_manhattan` and `rl_graph_neighbors_cardinal_passable`).
- Compilation and double-run verification are offloaded to CPU-only worker `pro5kvrdma2` under `/dev/shm/libroguelike_work` (`nice -n 10`, zero GPU).
