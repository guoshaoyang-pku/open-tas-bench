# ext_py_mtafoya_sokoban

Headless `open-tas-bench` adapter for **mtafoya-web/sokoban**.

- **Upstream repo:** `https://github.com/mtafoya-web/sokoban`
- **Commit:** `79c534b2fe567aa67984a4d6b4c3bd8397352ea4` (`79c534b2fe`)
- **License:** MIT
- **Language:** Python 3.10.12 (pure stdlib; zero RNG, clock, or DOM dependencies)

## Shim Design

`adapter.py` wraps upstream `game.Board`, `game.Rules`, `driver.try_move`, and `driver.goal_test` directly:

- `easy_001_upstream_preset_2box` loads the exact unmodified `game.Board()` preset from `game.py`.
- Levels 2–8 are curated Sokoban layouts across `easy`, `medium`, `hard`, and `expert` tiers (because the upstream repository bundles only 1 preset board in `game.Board.__fillBoard()`). Every level is instantiated as a `game.Board` object and stepped strictly through upstream `driver.try_move` and verified with `driver.goal_test`.

## Solvers

- **Baseline (`baseline_greedy_weighted_h100`):** Greedy push-macro best-first search (`f = 100 * h_min_push_match + g_pushes`), no reverse-pull dead-square pruning or 2×2 deadlock pruning.
- **TAS Optimal (`tas_exact_push_astar_moves`):** Exact move-optimal deterministic push-macro A* (`f = g_moves + h_min_push_match`, tie-break `(g_moves, g_pushes, seq)`) with reverse-pull dead-square precomputation, sound 2×2 deadlock pruning, and exact bitmask-DP min-cost bipartite matching push-distance heuristic.

## Reproduce

```bash
python3 harness/adapters/ext_py_mtafoya_sokoban/cli.py \
  --upstream-dir /path/to/mtafoya-sokoban \
  --out-dir submissions/runs \
  --summary-out harness/adapters/ext_py_mtafoya_sokoban/summary.json
```
