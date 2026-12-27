# JS Triqui Engine Air-Jump 120 Hz Speedrun

Climb the `triqui_airjump` room at 120 Hz and land on the top platform in minimal ticks (lower is better).

## Spec
- **Task / Game**: `tasbench-js-triqui-airjump` | `ext_js_triqui_engine` / `triqui_airjump` (seed `42`, `120 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_triqui_engine/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `900` (`baseline_scripted`) -> `343` (`343` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_triqui_engine","level_id":"triqui_airjump","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 120 Hz input strings (`"_"` or combinations of `L,R,U,D,J,X`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
