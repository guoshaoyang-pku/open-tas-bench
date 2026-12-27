# JS RogueFut Career Tactics: seed_404_532

Maximize career score across divisions via formation, draft, and match tactics. Level: `seed_404_532` (seed 404).

## Spec
- **Task / Game**: `tasbench-js-roguefut-seed-404-532` | `ext_js_roguefut` / `seed_404_532` (seed `404`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_roguefut/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Career score (matches_won*1000 + divisions_cleared*2500 + goals*10 + round(peligro); higher is better)` (higher is better); continuous score
- **Baseline / Target**: `4157` (`baseline_greedy_first`) -> `26784` (`52` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_roguefut","level_id":"seed_404_532","rng_seed":404,"actions":[...]}
```
- **Actions**: List of tactical decision dicts `{"tipo": str, ...}` across a 4-division career.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
