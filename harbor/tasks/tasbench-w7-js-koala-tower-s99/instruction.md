# Koala Tower Defense (seed 99)

Maximize wave and kill score on Koala Tower tier1_front1_fresh (seed 99).

## Spec
- **Task / Game**: `tasbench-w7-js-koala-tower-s99` | `ext_js_koala_tower` / `tier1_front1_fresh` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_koala_tower/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `wave_score (waves_cleared*10000 + kills)` (higher is better); continuous score
- **Baseline / Target**: `50155.0` (`baseline_cheapest`) -> `130378` (`30621` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_koala_tower","level_id":"tier1_front1_fresh","rng_seed":99,"actions":[...]}
```
- **Actions**: Timed upgrade command dicts `{"t":tick,"cmd":{"type":"buyBattleUpgrade","id":"..."}}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
