# ext_py_ai_search_problem

Headless open-tas-bench adapter for [NhanPhamThanh-IT/AI-Search-Problem](https://github.com/NhanPhamThanh-IT/AI-Search-Problem) (Rush Hour sliding-block puzzle solvers).

## Upstream Metadata
- **Repo:** `NhanPhamThanh-IT/AI-Search-Problem`
- **Commit:** `9f1367e2df19477776c05044478d6a0ef3a8a39b`
- **License:** MIT
- **Solvers:** `DFSSolver`, `BFSSolver`, `UCSSolver`, `AStarSolver` (pure stdlib Python)
- **Maps curated:** 8 diverse 6x6 boards from `src/maps/map{2,3,4,5,6,8,9,10}.json` (3–11 vehicles, including length-3 truck boards `map9.json` and `map10.json`).

## Shims
- Headless `pygame` stub in `sys.modules` so `core/vehicle.py` and `core/board.py` import cleanly without a GUI.
- Working-directory switch to `vendor/src/` during import/execution so `config/settings.py` loads `vendor/src/config/config.json` directly.
- Uses `core.map_loader.load_map_from_json` (rather than `utils.helper.load_map_from_json`, which has an upstream dict-vs-list bug when constructing `Board`).
- Deterministic `random.seed(42)` before board construction (upstream only uses `random` for vehicle display colors).

## Benchmark Summary (`pro5kvrdma2`, Python 3.10.12, double-run verified)
| Level | Map | Vehicles | Truck | DFS (len/cost/exp) | BFS (len/cost/exp) | UCS (len/cost/exp) | A* (len/cost/exp) |
|---|---|---:|:---:|---:|---:|---:|---:|
| `map02_3v_warmup` | `map2.json` | 3 | No | 5 / 10 / 5 | 5 / 10 / 50 | 5 / 10 / 50 | 5 / 10 / 45 |
| `map03_4v_intro` | `map3.json` | 4 | No | 41 / 82 / 41 | 6 / 12 / 174 | 6 / 12 / 174 | 6 / 12 / 155 |
| `map04_5v_basic` | `map4.json` | 5 | No | 29 / 58 / 29 | 6 / 12 / 745 | 6 / 12 / 745 | 6 / 12 / 378 |
| `map05_6v_corridor` | `map5.json` | 6 | No | 226 / 452 / 226 | 7 / 14 / 1937 | 7 / 14 / 1937 | 7 / 14 / 1316 |
| `map06_7v_weave` | `map6.json` | 7 | No | 182 / 364 / 182 | 8 / 16 / 2074 | 8 / 16 / 2074 | 8 / 16 / 1351 |
| `map08_9v_dense` | `map8.json` | 9 | No | 2378 / 4756 / 2384 | 8 / 16 / 6105 | 8 / 16 / 6105 | 8 / 16 / 2539 |
| `map09_10v_truck` | `map9.json` | 10 | Yes | 601 / 1399 / 601 | 11 / 25 / 7686 | 11 / 25 / 9812 | 11 / 25 / 3859 |
| `map10_11v_truck_max` | `map10.json` | 11 | Yes | 391 / 865 / 395 | 14 / 31 / 1706 | 14 / 31 / 1778 | 14 / 31 / 1495 |

All 16 canonical replay files (`baseline_dfs` and `tas_opt_astar`) passed 100% double-run determinism verification (`determinism_hash`, `actions_sha256`, `state_sha256`) and independent forward replay verification to the goal state.
