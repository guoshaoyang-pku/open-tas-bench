# ext_js_ch3cocooh_sokoban

Headless Node.js adapter for [`CH3COCOOH/sokoban`](https://github.com/CH3COCOOH/sokoban) (MIT License, Copyright (c) 2026 CH3COCOOH, commit `5e2cee8bf91dbb24558ab7fc2a3739c878053251`).

## Upstream Rules, Shim & Determinism
- Ports the clean headless `src/backend/` engine (`game.ts`, `grid.ts`, `level.ts`, `tracer/single_tracer.ts`, `constant/{game_status,move_type}.ts`) into zero-dependency ESM (`adapter.mjs`).
- **Minimal `lodash` shim (`lodash_shim.mjs`)**: Upstream `src/backend/game.ts` and `solver.ts` import `lodash` solely for `_.cloneDeep(...)`. `lodash_shim.mjs` provides a pure JS `cloneDeep` supporting `Set`, `Map`, arrays, plain objects, and class instances.
- **Alphabet**: Exact upstream tokens `1` (player), `x` (wall/border), `@` (target), `B` (box), `+` (floor), `-` (unreachable space).
- **Zero RNG / clock / DOM**: `src/backend/` has 0 `Math.random`, 0 `Date.now`, 0 `performance.now`, 0 `requestAnimationFrame`, 0 `document`, 0 `window` (`rng_seed: 0`, `rng_used: false`).
- **Upstream `solver.ts` note**: Upstream `Solver.solve()` is a stack-based DFS (`next.pop()`), not shortest-path optimal, and `Solver.serialize()` sorts box indices lexicographically (`Array.from(boxPoints).sort().join(",")`) rather than numerically (`(a, b) => a - b`). `adapter.mjs` uses numeric sorting for canonical state hashing and exposes `upstreamLexSerialize()` for diagnostics.
- **Canonical actions**: `["U", "D", "L", "R"]` mapped to upstream `MoveTypeConstant` (`UP`, `DOWN`, `LEFT`, `RIGHT`).
- **Score metric**: `10000 - total_moves` when solved (`boxes_on_goal * 100 - total_moves` when unsolved; higher is better).
- **Strictly Sokoban**: Excludes Snake and any unrelated repos from Batch 46.

## Curated Levels (7 puzzles)
| Level ID | Grid | Boxes | Source | Baseline (`w=3`, pushes) | TAS (`w=1`, move-optimal) | Saved | Expanded (TAS) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `level_01_upstream_1` | 6×6 | 2 | `upstream:src/backend/level.ts#1` | 37m / 9p | 29m / 9p (`opt=true`) | 8 | 38 |
| `level_02_upstream_2` | 3×6 | 1 | `upstream:src/backend/level.ts#2` | 2m / 2p | 2m / 2p (`opt=true`) | 0 | 3 |
| `level_03_l_corridor` | 6×7 | 2 | `curated_corridor` | 19m / 5p | 8m / 5p (`opt=true`) | 11 | 9 |
| `level_04_two_box_detour` | 6×8 | 2 | `curated_detour` | 14m / 6p | 14m / 6p (`opt=true`) | 0 | 29 |
| `level_05_three_box_chamber` | 7×7 | 3 | `curated_chamber` | 22m / 6p | 13m / 6p (`opt=true`) | 9 | 94 |
| `level_06_three_box_switchback` | 7×8 | 3 | `curated_switchback` | 27m / 9p | 23m / 9p (`opt=true`) | 4 | 1503 |
| `level_07_four_box_cross` | 8×8 | 4 | `curated_cross` | 38m / 9p | 18m / 9p (`opt=true`) | 20 | 539 |

## Usage
```bash
# Run baseline (w=3 pushes) vs TAS (w=1 exact move-optimal A*) and emit submission JSONs
node harness/adapters/ext_js_ch3cocooh_sokoban/cli.mjs \
  --mode bench \
  --out-dir submissions/runs \
  --max-expanded 800000 \
  --time-limit-ms 30000

# Double-run verify emitted submission JSONs
node harness/adapters/ext_js_ch3cocooh_sokoban/cli.mjs \
  --mode verify \
  --verify-files submissions/runs/ext_js_ch3cocooh_sokoban_*.json
```
