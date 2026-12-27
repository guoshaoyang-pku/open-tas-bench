# Mineswift: ms_exp_16x30_m99_s808 (seed 808)

Minimize `Penalty-adjusted clicks (open_actions + 10000 if unsolved, lower is better)` on Mineswift level `ms_exp_16x30_m99_s808` (seed 808) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-mineswift-ms-exp-16x30-m99-s808` | `ext_js_mineswift` / `ms_exp_16x30_m99_s808` (seed `808`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_mineswift/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Penalty-adjusted clicks (open_actions + 10000 if unsolved, lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10003.0` (`baseline_local_1step_v1`) -> `199` (`296` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_mineswift","level_id":"ms_exp_16x30_m99_s808","rng_seed":808,"actions":[...]}
```
- **Actions**: Cell open/flag action tokens per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
