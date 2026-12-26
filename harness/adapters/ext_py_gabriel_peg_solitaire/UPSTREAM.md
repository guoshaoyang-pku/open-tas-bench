# Upstream Source: `gabriel-accetta/peg-solitaire-solver`

- **Repository URL**: https://github.com/gabriel-accetta/peg-solitaire-solver
- **Adapter ID**: `ext_py_gabriel_peg_solitaire`
- **Language**: Python (stdlib only for search; optional Pillow only in `output_solution_images()`)
- **License**: Unspecified (no `LICENSE` file, no license statement in `README.md`, and no license headers in `peg.py`; GitHub API metadata could not be queried in this environment due to URL policy)
- **Pinned Commit**: `0887da1480d170e899a3cdd5b1112097bb08e60d` (`0887da1480d1`)
- **Batch 65 Smoke Status**: `PASS_CORE`
- **Files Copied**: `upstream/peg.py` (unmodified, 187 lines), `upstream/README.md`, `upstream/games/*.txt`

## Determinism & Wrapping Notes

- Upstream `peg.py` defines `Node`, `Frontier`, and `Game` (including `Game.neighbors()` and exact DFS `Game.solve()`), with zero `random`, zero DOM, and zero `input()`.
- Top-level lines 184–187 execute `g = Game(sys.argv[1])` unconditionally without an `if __name__ == "__main__":` guard, so `adapter.py` parses `peg.py` via `ast` and compiles only imports, class definitions, and function definitions into an isolated namespace—keeping `upstream/peg.py` 100% unmodified.
- The adapter compares two deterministic policies across 8 diverse 7x7 English Peg Solitaire boards (including upstream `games/ship.txt`):
  1. `baseline`: `baseline_greedy_first_move` — repeatedly selects the first legal jump returned by upstream `Game.neighbors(node)` until 1 peg remains or no legal moves exist.
  2. `tas_solver`: `tas_upstream_exact_dfs` — invokes upstream `Game.solve()` directly to find a winning jump sequence leaving 1 peg on the board.
