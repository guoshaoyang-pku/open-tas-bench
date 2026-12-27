# Hayao Lumen 6x6 (seed 99)

Solve the 6x6 Lumen light-beam puzzle (seed 99) beating greedy baseline score.

## Spec
- **Task / Game**: `tasbench-w7-js-hayao-lumen-s99` | `ext_js_hayao_js_lumen` / `lumen_6x6_band1800_exact3` (seed `99`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_hayao_js/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (prisms_lit*100 + solved bonus + spark efficiency + max cascade wave depth; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `2420.0` (`baseline_greedy`) -> `2440` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_hayao_js_lumen","level_id":"lumen_6x6_band1800_exact3","rng_seed":99,"actions":[...]}
```
- **Actions**: List of integer cell indices `0..35` to toggle.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
