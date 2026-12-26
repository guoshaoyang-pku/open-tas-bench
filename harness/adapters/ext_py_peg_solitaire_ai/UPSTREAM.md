# Upstream Source: `besford/Peg-Solitaire-AI`

- **Repository URL**: https://github.com/besford/Peg-Solitaire-AI
- **Adapter ID**: `ext_py_peg_solitaire_ai`
- **Language**: Python (stdlib only)
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Pinned Commit**: `45acb0200a56f7ca3c397acc07cc3351b0c425b8` (`45acb0200a56`)
- **Batch 62 Smoke Status**: `PASS_CORE`
- **Files Copied**: `upstream/Peg Solitaire AI.py` (unmodified, 433 lines)

## Determinism & Wrapping Notes

- Upstream exposes `State`, `get_successors`, `move_north`, `move_south`, `move_east`, `move_west`, `count_pegs`, `bfs`, `dfs`, `aStar`, `heuristic1`, `heuristic2`, `heuristic3`, `bfs_board`, `dfs_board`, `init_board`, `bfs_goal`, and `dfs_goal` under an `if __name__ == "__main__":` guard with zero `random`, zero DOM, and zero `input()`.
- Upstream `time` imports are only invoked inside the standalone CLI timing wrappers (`bfs_solution`, `dfs_solution`, etc.), which are not called by the adapter.
- The adapter compares two deterministic policies:
  1. `baseline_greedy_first_move`: picks the first legal move returned by upstream `get_successors(state)` at each step until solved or deadlocked.
  2. `tas_upstream_solver`: searches using upstream `State` and `get_successors` (using upstream `dfs` on smaller boards and deterministic heuristic-ordered DFS with a closed set on larger boards) to reach the exact goal board.
