# ext_js_sokosolve

Headless deterministic Node.js adapter for [`yahiaetman/sokosolve`](https://github.com/yahiaetman/sokosolve) (MIT License, Copyright (c) 2021 Yahia Zakaria, commit `b931d58eb8ad7579dd370831912f87afa28424f7`).

## Upstream Scope & Rules
- Strictly **Sokoban** (Snake excluded).
- Upstream is a pure C Sokoban solver (`solver.c`, `hashmap.c`, `hashmap.h`, `bitset.h`, `solver.h`, `solver_types.h`) with a Python CFFI binding.
- Zero runtime RNG (`rng_seed: 0`, `rng_used: false`). The two `rand()` references in `hashmap.c` are gated behind `rand_alloc_fail = false` (disabled allocation-failure test hook).
- `adapter.mjs` reproduces the exact tile alphabet and outer-wall padding rules from `solver.h::parse_problem()` (`.` empty, `W`/`w` wall, `A`/`a` player, `1` crate, `0` goal, `+` player on goal, `g` crate on goal; `WxH` padded to `(W+2)x(H+2)`).
- Canonical actions: `["U", "D", "L", "R"]`.
- Score metric: `10000 - total_moves` when solved (`boxes_on_goal * 100 - total_moves` otherwise; higher is better).

## Curated Levels (8 Upstream Puzzles)
| Level ID | Source File | Grid | Boxes | Baseline GBFS (moves/pushes) | TAS Exact A* (moves/pushes) | Saved | Optimal Proven |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `tests_4x4_04` | `test_cases/tests_4x4.txt` | 4x4 | 2 | 15 / 4 | 12 / 4 | 3 | Yes (BFS=12) |
| `tests_4x4_05` | `test_cases/tests_4x4.txt` | 4x4 | 3 | 2 / 1 | 2 / 1 | 0 | Yes (BFS=2) |
| `tests_rect_02` | `test_cases/tests_rect.txt` | 4x3 | 2 | 4 / 2 | 4 / 2 | 0 | Yes (BFS=4) |
| `tests_rect_03` | `test_cases/tests_rect.txt` | 3x4 | 2 | 9 / 2 | 9 / 2 | 0 | Yes (BFS=9) |
| `example_7x7` | `example.py` | 7x7 | 4 | 49 / 12 | 21 / 8 | 28 | Yes (BFS=21) |
| `tests_7x7_02` | `test_cases/tests_7x7.txt` | 7x7 | 8 | 35 / 7 | 15 / 5 | 20 | Yes (BFS=15) |
| `tests_7x7_04` | `test_cases/tests_7x7.txt` | 7x7 | 5 | 128 / 38 | 54 / 26 | 74 | Yes (BFS=54) |
| `tests_rect_01` | `test_cases/tests_rect.txt` | 11x6 | 13 | 82 / 27 | 59 / 27 | 23 | Yes (BFS=59) |

## Usage
```bash
# Run baseline GBFS (h=1, g=0) vs exact A* (h=1, g=1) with BFS cross-check
node harness/adapters/ext_js_sokosolve/cli.mjs \
  --lib /path/to/libsokosolve.so \
  --out-dir /path/to/out \
  --max-iterations 5000000 \
  --capacity 10000000

# Pure Node.js double-run verification (no C/Python required)
node harness/adapters/ext_js_sokosolve/cli.mjs \
  --mode verify \
  --verify-files submissions/runs/ext_js_sokosolve_*.json
```
