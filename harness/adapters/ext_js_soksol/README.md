# ext_js_soksol

Headless Node.js adapter for [`alexander-fenster/soksol`](https://github.com/alexander-fenster/soksol) (MIT License, Copyright (c) 2013 Alexander Fenster, commit `6d00bc311e217f3e88c30f58bfd7def9f2eb595e`).

## Upstream Rules & Determinism
- Ports the exact upstream `soksol.c` cell bitmasks (`WALL=1`, `BOX=2`, `DEST=4`, `CURR=8`), 4-bit nibble packing (`encodePosition`), input alphabet (`# . o x X s S`), and `NMAX=16` / `MAXBOX=16` bounds into zero-dependency ESM (`adapter.mjs`).
- Zero RNG (`rng_seed: 0`, `rng_used: false`). Double-run verification checks exact equality of `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, `frames_or_moves`, and `solved`.
- Canonical actions: `["U", "D", "L", "R"]` mapped to upstream `["up", "down", "left", "right"]`.
- Score metric: `10000 - total_moves` when solved (`boxes_on_goal * 100 - total_moves` when unsolved; higher is better).
- **Upstream bug documented (`soksol.c:345`)**: In `solve()`, initial box-on-goal counting indexes `field[j][i]` instead of `field[i][j]`. On non-square boards with pre-placed `X` boxes (`level_04_nonsquare_preplaced`), upstream reports `0` instead of `1` initial box on goal. `adapter.mjs` fixes the indexing while retaining `countBoxesOnGoalUpstreamBug()` for diagnostics.
- **Cross-check vs compiled upstream C binary**: On verbatim upstream `input.txt` (`level_05_fenster_input`, 9×9, 5 boxes), `tas_astar_move_optimal` finds **185 moves** (42 pushes, 35,825 expanded states, 0.349s), matching the compiled upstream `soksol` BFS exact optimum of **185 moves** (863,032 queued states, 0.89s).

## Curated Levels (7 puzzles)
| Level ID | Grid | Boxes | Source | Notes |
| --- | --- | --- | --- | --- |
| `level_01_micro_pair` | 5×6 | 2 | `curated_warmup` | Minimal warmup sanity check |
| `level_02_start_on_goal` | 6×6 | 2 | `curated_alphabet_test` | Exercises upstream `X` (box-on-goal) and `S` (player-on-goal) tokens |
| `level_03_corridor_shuffle` | 7×6 | 2 | `curated_nonsquare` | Non-square corridor parking & routing |
| `level_04_nonsquare_preplaced` | 6×8 | 3 | `curated_bug_probe` | Non-square with pre-placed `X`; exposes `soksol.c:345` `field[j][i]` swap bug |
| `level_05_fenster_input` | 9×9 | 5 | `upstream:input.txt` | Exact verbatim upstream `input.txt` (optimal = 185 moves) |
| `level_06_three_box_vault` | 7×7 | 3 | `curated_vault` | Vault push-vs-move trade-off (33m/7p baseline vs 23m/9p optimal) |
| `level_07_four_box_cross` | 8×8 | 4 | `curated_cross` | Symmetric cross room with central pillar (39m/13p vs 25m/13p) |

## Usage
```bash
# Run baseline (w=3 pushes) vs TAS (w=1 exact move-optimal A*) and emit submission JSONs
node harness/adapters/ext_js_soksol/cli.mjs \
  --mode bench \
  --out-dir submissions/runs \
  --max-expanded 800000 \
  --time-limit-ms 30000

# Double-run verify emitted submission JSONs
node harness/adapters/ext_js_soksol/cli.mjs \
  --mode verify \
  --verify-files submissions/runs/ext_js_soksol_*.json
```
