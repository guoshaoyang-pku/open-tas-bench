# JS Roguelite Core 4-Map Run: demo_4map_normal (seed 1337)

Maximize 4-map roguelite run score across battles, evolutions, and navigation. Level: `demo_4map_normal` (seed 1337).

## Spec
- **Task / Game**: `tasbench-js-roguelite-core-demo-4map-normal-s1337` | `ext_js_roguelite_core` / `demo_4map_normal` (seed `1337`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_roguelite_core/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `run_score` (higher is better); continuous score
- **Baseline / Target**: `6835` (`baseline_upstream_greedy`) -> `17027` (`81` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_roguelite_core","level_id":"demo_4map_normal","rng_seed":1337,"actions":[...]}
```
- **Actions**: List of action tokens (`"U|D|L|R"` or `"<PREFIX>:<arg>"`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
