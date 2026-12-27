# JS Web Game TD S-Curve 10-Wave Defense

Clear all 10 waves on `lv2_scurve` (seed 20260492) without losing all lives.

## Spec
- **Task / Game**: `tasbench-js-web-game-td-scurve` | `ext_js_web_game_td` / `lv2_scurve` (seed `20260492`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_web_game_td/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Waves cleared` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `3` (`baseline_greedy_archer`) -> `10` (`8270` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_web_game_td","level_id":"lv2_scurve","rng_seed":20260492,"actions":[...]}
```
- **Actions**: List of timed action dicts `{tick, type, [towerType], [x], [y]}` (`placeTower|upgradeTower|sellTower|startNextWave`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
