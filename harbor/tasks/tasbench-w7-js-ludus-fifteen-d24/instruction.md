# Ludus Fifteen (fifteen_d24)

Solve Ludus fifteen_d24 in minimum moves using unmodified upstream Ludus engine.

## Spec
- **Task / Game**: `tasbench-w7-js-ludus-fifteen-d24` | `ext_js_ludus` / `fifteen_d24` (seed `2026`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ludus/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `100.0` (`baseline_greedy`) -> `22` (`22` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ludus","level_id":"fifteen_d24","rng_seed":2026,"actions":[...]}
```
- **Actions**: Strings `"tile:<v>@<from>-><empty>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
