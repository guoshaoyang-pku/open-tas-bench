# JS Bridges 10x10 Hard 22-Island Solve

Connect all 22 islands on `bridges_10x10_i22_hard_s606` with minimal bridge edits (lower is better).

## Spec
- **Task / Game**: `tasbench-js-bridges-10x10` | `ext_js_bridges` / `bridges_10x10_i22_hard_s606` (seed `606`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_bridges/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Penalty-adjusted bridge edits (actions + 10000 if unsolved, lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10009` (`baseline_greedy_forced_v1`) -> `21` (`21` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_bridges","level_id":"bridges_10x10_i22_hard_s606","rng_seed":606,"actions":[...]}
```
- **Actions**: List of bridge edit strings `"B:<u_id>-<v_id>:<count>"` (`count in 0..2`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
