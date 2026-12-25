# ext_js_eonova_sokoban

Headless Node.js adapter for [`eonova/sokoban`](https://github.com/eonova/sokoban) (MIT License, commit `187cf997aa8250b648f1b2c5f9a46e05f37c`, 2024-04-16).

## Upstream Rules & Determinism
- Loads the **verbatim upstream TypeScript** `src/stores/game.ts` (`useGameStore().move` and `BlockStatus`) and `src/data/index.ts` directly via Node v22 `stripTypeScriptTypes` (`mode: "transform"`) in `ts_loader.mjs`, with lightweight in-memory shims for `pinia`, `ref`, `toRaw`, `useStorage`, and `localStorage`.
- Zero RNG (`rng_seed: 0`, `rng_used: false`). Every move is deterministic and double-run verified directly through upstream `store.move(scene, dir)`.
- Canonical actions: `["U", "D", "L", "R"]`, mapped to upstream `["up", "down", "left", "right"]`.
- Win condition matches upstream `handleGameStatus()`: no cell remains `BlockStatus.Target` (`2`) or `BlockStatus.KeeperTarget` (`6`).
- Score metric: `10000 - total_moves` when solved (`boxes_on_goal * 100 - total_moves` when unsolved; higher is better).

## Curated Levels (7 of 10 upstream levels)
| Level ID | Name | Grid | Boxes | Notes |
| --- | --- | --- | --- | --- |
| `level_01_one` | `one` | 5×5 | 2 | Tutorial, exact move-optimal proof |
| `level_02_two` | `two` | 8×9 | 7 | 1 box starts on goal, 7 `Empty (-1)` border tiles, exact move-optimal proof |
| `level_03_three` | `three` | 22×11 | 6 | Classic Thinking Rabbit #1, push-optimal proven (116 pushes) |
| `level_04_four` | `four` | 14×10 | 10 | Classic Thinking Rabbit #2 (hard boundary) |
| `level_05_five` | `five` | 17×10 | 11 | Classic Thinking Rabbit #3 (hard boundary) |
| `level_08_eight` | `eight` | 12×11 | 10 | Classic Thinking Rabbit #6 (hard boundary) |
| `level_09_nine` | `nine` | 13×12 | 11 | Classic Thinking Rabbit #7 (hard boundary) |

## Usage
```bash
# Run baseline vs TAS and emit submission JSONs
node harness/adapters/ext_js_eonova_sokoban/cli.mjs \
  --repo-path /path/to/eonova/sokoban \
  --levels 1,2,3,4,5,8,9 \
  --out-dir /path/to/out

# Double-run verify existing submission JSONs
node harness/adapters/ext_js_eonova_sokoban/cli.mjs \
  --repo-path /path/to/eonova/sokoban \
  --mode verify \
  --verify-files submissions/runs/ext_js_eonova_sokoban_*.json
```
Optional `--solver-bin <path>` enables an accelerated native push-macro A* solver for larger classic Sokoban boards; all emitted replays are still replayed and double-run verified verbatim against upstream `src/stores/game.ts`.
