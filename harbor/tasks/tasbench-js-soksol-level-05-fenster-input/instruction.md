# JS Soksol Sokoban: level_05_fenster_input

Solve the Sokoban board in minimal moves (`10000 - total_moves`). Level: `level_05_fenster_input` (seed 0).

## Spec
- **Task / Game**: `tasbench-js-soksol-level-05-fenster-input` | `ext_js_soksol` / `level_05_fenster_input` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_soksol/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Move-optimal score (10000 - total_moves when solved; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9785` (`baseline_push_macro_w3`) -> `9815` (`185` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_soksol","level_id":"level_05_fenster_input","rng_seed":0,"actions":[...]}
```
- **Actions**: List of single-letter direction strings in `{"U", "D", "L", "R"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
