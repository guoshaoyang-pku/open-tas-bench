# Hayao Small Flame (seed 42)

Clear nightshaft_0death_gold_fast (seed 42) with maximum speed/gold score.

## Spec
- **Task / Game**: `tasbench-w7-js-hayao-small-flame-s42` | `ext_js_hayao_js_small_flame` / `nightshaft_0death_gold_fast` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_hayao_js/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Speedrun score (3000 - ticks when won, 0 otherwise; higher is better; 0 deaths, gold fuel >= 0.45)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `2210.0` (`builtin_bot`) -> `2893` (`107` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_hayao_js_small_flame","level_id":"nightshaft_0death_gold_fast","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick integer input bitmasks (`0..63`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
