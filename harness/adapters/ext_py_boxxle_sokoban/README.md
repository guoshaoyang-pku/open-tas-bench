# ext_py_boxxle_sokoban

Headless `open-tas-bench` adapter for **bravegnu/python-sokoban** (110 Boxxle 1 levels).

- **Upstream repo:** `https://github.com/bravegnu/python-sokoban`
- **Commit:** `e4fef7c9e0b3901d6b821118b52d8c3f9ead0203` (`e4fef7c9e0b3`)
- **License:** MIT
- **Language:** Python 3.10.12 (stdlib; zero RNG, clock, or DOM dependencies; 2-line `pygame` module stub)

## Shim Design

`adapter.py` stubs `pygame` via:

```python
if "pygame" not in sys.modules:
    sys.modules["pygame"] = types.ModuleType("pygame")
```

and imports upstream `sokoban.World`, `sokoban.GameEngine`, and `sokoban.Dir` directly. All 8 curated levels come verbatim from upstream `levels.json` (110 Boxxle 1 levels) across `easy`, `medium`, `hard`, and `expert` tiers. Every action sequence is executed strictly through `GameEngine.move` and checked with `GameEngine.is_game_over`.

## Solvers

- **Baseline (`baseline_greedy_weighted_h100`):** Greedy weighted push-macro best-first search (`f = 100 * h_min_push_match + g_pushes`), no reverse-pull dead-square pruning or 2×2 deadlock pruning (budget: 8,000 expanded nodes).
- **TAS Optimal (`tas_exact_push_astar_moves`):** Exact move-optimal deterministic push-macro A* (`f = g_moves + h_min_push_match`, keyed on exact `(boxes, player)` state, tie-break `(g_moves, g_pushes, seq)`) with reverse-pull dead-square precomputation, sound 2×2 deadlock pruning, and exact bitmask-DP min-cost bipartite matching push-distance heuristic (budget: 30,000 expanded nodes).

## Reproduce

```bash
python3 harness/adapters/ext_py_boxxle_sokoban/cli.py \
  --upstream-dir /path/to/python-sokoban \
  --out-dir submissions/runs \
  --summary-out harness/adapters/ext_py_boxxle_sokoban/summary.json
```
