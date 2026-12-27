# JS RuleShift World-2 Level-1 Optimal Moves

Reach the goal on `w2-l1` while respecting dynamic rule triggers in minimal actions (lower is better).

## Spec
- **Task / Game**: `tasbench-js-ruleshift-w2l1` | `ext_js_ruleshift` / `w2-l1` (seed `100003`, `10 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ruleshift/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Actions` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `12` (`baseline_greedy_direct`) -> `8` (`8` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ruleshift","level_id":"w2-l1","rng_seed":100003,"actions":[...]}
```
- **Actions**: List of commands in `{"UP","DOWN","LEFT","RIGHT","RESPAWN"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
