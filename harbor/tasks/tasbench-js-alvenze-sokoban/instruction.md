# JS Alvenze Sokoban Level-05 Move-Optimal Clear

Solve `level_05_detour_3box` in minimal total moves (score = `10000 - total_moves` when solved).

## Spec
- **Task / Game**: `tasbench-js-alvenze-sokoban` | `ext_js_alvenze_sokoban` / `level_05_detour_3box` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_alvenze_sokoban/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Move-optimal score (10000 - total_moves when solved; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9942` (`baseline_alvenze_push_optimal`) -> `9968` (`32` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_alvenze_sokoban","level_id":"level_05_detour_3box","rng_seed":0,"actions":[...]}
```
- **Actions**: List of direction strings in `{"U", "D", "L", "R"}` replayed on the Node.js `ext_js_alvenze_sokoban` kernel.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
