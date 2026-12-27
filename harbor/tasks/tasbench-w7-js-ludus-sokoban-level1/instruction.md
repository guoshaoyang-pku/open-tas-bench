# Ludus Sokoban (sokoban_level1)

Solve Ludus sokoban_level1 in minimum moves using unmodified upstream Ludus engine.

## Spec
- **Task / Game**: `tasbench-w7-js-ludus-sokoban-level1` | `ext_js_ludus` / `sokoban_level1` (seed `1`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ludus/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `120.0` (`baseline_unsolved_cap`) -> `41` (`41` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ludus","level_id":"sokoban_level1","rng_seed":1,"actions":[...]}
```
- **Actions**: Direction strings `"up"|"down"|"left"|"right"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
