# TowerClaudeFence (dust_ridge_outpost_brutal)

Clear all waves on TowerClaudeFence dust_ridge_outpost_brutal maximizing cash, lives, and early-call score.

## Spec
- **Task / Game**: `tasbench-w7-js-towerclaudefence-dust-ridge-outpost-brutal` | `ext_js_towerclaudefence` / `dust_ridge_outpost_brutal` (seed `dust-ridge-outpost:brutal`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_towerclaudefence/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Composite score: cleared(+100k) + zero_leaks(+50k) + lives*5k + cash + max(0,60000-ticks) + early_bonus*2` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `18073.0` (`baseline_greedy`) -> `241977` (`20186` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_towerclaudefence","level_id":"dust_ridge_outpost_brutal","rng_seed":"dust-ridge-outpost:brutal","actions":[...]}
```
- **Actions**: Timed command dicts `{"t":tick,"cmd":{"type":"build"|"upgrade"|"callWave"|...,...}}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
