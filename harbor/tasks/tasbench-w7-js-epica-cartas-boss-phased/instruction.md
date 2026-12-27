# Epica Cartas (boss_phased)

Win the boss_phased card duel with maximum remaining HP and minimum turns.

## Spec
- **Task / Game**: `tasbench-w7-js-epica-cartas-boss-phased` | `ext_js_epica_cartas` / `boss_phased` (seed `512`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_epica_cartas/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `duel_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `80.0` (`upstream_ia_baseline`) -> `1225` (`100` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_epica_cartas","level_id":"boss_phased","rng_seed":512,"actions":[...]}
```
- **Actions**: List of turn action dicts `{"step":i,"turn":t,"actor":0|1,"phase":"...","action":{"tipo":"...",...}}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
