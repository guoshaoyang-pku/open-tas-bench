# Epica Cartas (relic_control)

Win the relic_control card duel with maximum remaining HP and minimum turns.

## Spec
- **Task / Game**: `tasbench-w7-js-epica-cartas-relic-control` | `ext_js_epica_cartas` / `relic_control` (seed `777`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_epica_cartas/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `duel_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `55.0` (`upstream_ia_baseline`) -> `1295` (`96` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_epica_cartas","level_id":"relic_control","rng_seed":777,"actions":[...]}
```
- **Actions**: List of turn action dicts `{"step":i,"turn":t,"actor":0|1,"phase":"...","action":{"tipo":"...",...}}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
