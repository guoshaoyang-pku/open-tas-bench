# JS Supaplex Level-06 Portals 20 Hz Speedrun

Collect required infotrons and clear `level_06_portals` in minimal ticks (lower is better).

## Spec
- **Task / Game**: `tasbench-js-supaplex-portals` | `ext_js_supaplex` / `level_06_portals` (seed `0`, `20 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_supaplex/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `ticks_to_clear` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `42` (`baseline_greedy`) -> `32` (`32` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_supaplex","level_id":"level_06_portals","rng_seed":0,"actions":[...]}
```
- **Actions**: List of 20 Hz direction tokens in `{"U","D","L","R","N"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
