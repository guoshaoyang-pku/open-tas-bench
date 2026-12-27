# TowerClaudeFence (cinder_forge_normal)

Clear all waves on TowerClaudeFence cinder_forge_normal maximizing cash, lives, and early-call score.

## Spec
- **Task / Game**: `tasbench-w7-js-towerclaudefence-cinder-forge-normal` | `ext_js_towerclaudefence` / `cinder_forge_normal` (seed `cinder-forge:normal`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_towerclaudefence/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Composite score: cleared(+100k) + zero_leaks(+50k) + lives*5k + cash + max(0,60000-ticks) + early_bonus*2` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `36290.0` (`baseline_greedy`) -> `292250` (`20554` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_towerclaudefence","level_id":"cinder_forge_normal","rng_seed":"cinder-forge:normal","actions":[...]}
```
- **Actions**: Timed command dicts `{"t":tick,"cmd":{"type":"build"|"upgrade"|"callWave"|...,...}}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
