# ext_py_vlanx_sokoban

Headless `open-tas-bench` adapter for **vlanx/Sokoban-AI**.

- **Upstream repo:** `https://github.com/vlanx/Sokoban-AI`
- **Commit:** `33cd68b573d52f4983b6cddc1eeff353376e642e` (`33cd68b`)
- **License:** MIT
- **Language:** Python (stdlib only; zero external dependencies)
- **Bundled levels:** 167 `.xsb` maps under `levels/`

## Shim Design

`adapter.py` wraps upstream `Game` (`game.py`) and `Map` (`mapa.py`) directly without `server.py` sockets, `viewer.py`, or `asyncio.sleep`:

- `VlanxSokobanShim.step(action)` calls `game.keypress(action)` and `game.move(game.map.keeper, action)` synchronously so the final solved board state is preserved for `state_sha256` hashing (whereas unmodified `Game.update_keeper()` immediately replaces `self.map` with `level + 1`).
- Every solved replay is also verified against unmodified `Game.update_keeper()` returning `GameStatus.NEW_MAP` on the final action (`update_keeper_new_map_verified: true`).

## Curated Levels & Solvers

8 diverse `.xsb` levels across `easy`, `medium`, `hard`, and `expert` tiers (`1.xsb`, `2.xsb`, `11.xsb`, `16.xsb`, `49.xsb`, `50.xsb`, `63.xsb`, `92.xsb`).

- **Baseline (`baseline_greedy_weighted_h100`):** Greedy push-macro best-first search (`f = 100 * h + g_pushes`), no 2×2 deadlock pruning.
- **TAS Optimal (`tas_exact_push_astar_moves`):** Exact move-optimal push-macro A* (`f = g_moves + h_min_push_dist`, tie-break `g_pushes`) with reverse-pull dead-square precomputation and sound 2×2 deadlock pruning.

All 16 replays were solved and double-run verified on `pro5kvrdma2` (`nice -n 10`, Python 3.10.12, zero GPU, `/dev/shm/vlanx_sokoban_work`, cleaned up afterward).

## Reproduce

```bash
python3 harness/adapters/ext_py_vlanx_sokoban/cli.py \
  --upstream-dir /path/to/Sokoban-AI \
  --out-dir submissions/runs \
  --summary-out harness/adapters/ext_py_vlanx_sokoban/summary.json
```
