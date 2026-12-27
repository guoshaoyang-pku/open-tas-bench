# JS RogueFut Career Tactics: seed_303_352

Maximize career score across divisions via formation, draft, and match tactics. Level: `seed_303_352` (seed 303).

## Spec
- **Task / Game**: `tasbench-js-roguefut-seed-303-352` | `ext_js_roguefut` / `seed_303_352` (seed `303`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_roguefut/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Career score (matches_won*1000 + divisions_cleared*2500 + goals*10 + round(peligro); higher is better)` (higher is better); continuous score
- **Baseline / Target**: `2396` (`baseline_greedy_first`) -> `28770` (`51` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_roguefut","level_id":"seed_303_352","rng_seed":303,"actions":[...]}
```
- **Actions**: List of tactical decision dicts `{"tipo": str, ...}` across a 4-division career.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
