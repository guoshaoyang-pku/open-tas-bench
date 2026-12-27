# Tower Defense JS: stage1_standard (seed 101)

Maximize `Waves cleared` on Tower Defense JS level `stage1_standard` (seed 101) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-tower-defense-js-stage1-standard` | `ext_js_tower_defense_js` / `stage1_standard` (seed `101`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_tower_defense_js/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Waves cleared` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10.0` (`baseline_greedy_nearest`) -> `10` (`14986` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_tower_defense_js","level_id":"stage1_standard","rng_seed":101,"actions":[...]}
```
- **Actions**: Tower build/upgrade/wave actions per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
