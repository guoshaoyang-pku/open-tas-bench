# ext_py_klotski_pudup

- **Upstream Repo**: `pudup/klotski-solver`
- **Upstream URL**: https://github.com/pudup/klotski-solver
- **Upstream Commit**: `ee065609761e4cfb1ac6b8477847264a4822675a`
- **Language**: Python (3.10+)
- **License**: MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Batch 62 Status**: `PASS_WITH_SHIM`

## Shim Notes
- Bypasses optional `pygame_files/` GUI wrapper completely; imports only `solver_files/{Board,Constants,Solver}`.
- Seeds Python `random.seed(20261225)` before importing `solver_files.Board` so `zobrist_hash_table` is deterministic across runs.
- Replaces `board.hashes` (upstream `list`) with `_FastHashSet` (set-backed object supporting `append`, `__contains__`, `__len__`) so upstream `Solver.solve_bfs` avoids O(N²) duplicate-hash scans while executing the exact upstream BFS search loop verbatim.
- Captures stdout during `Solver.solve_bfs` execution and independently replays every returned move through a fresh `Board(grid)` instance to verify legality and goal attainment (`board[4][2] == 'd'`).

## Puzzles (8 Deterministic Klotski Instances)
1. `warmup_d8` — Derived 8-move puzzle (easy)
2. `mid_gate_d16` — Derived 16-move puzzle (easy-medium)
3. `quick_slide` — Derived 35-move puzzle (medium)
4. `twin_bars` — Derived 48-move puzzle (medium)
5. `upstream_easy` — Upstream `boards/easy.json` (82 moves, hard)
6. `upstream_default` — Upstream `boards/default.json` (116 moves, expert)
7. `upstream_hard` — Upstream `boards/hard.json` (124 moves, expert)
8. `upstream_harder` — Upstream `boards/harder.json` (131 moves, expert)
