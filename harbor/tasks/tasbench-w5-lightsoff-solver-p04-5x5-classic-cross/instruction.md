# Lights Off: p04_5x5_classic_cross (seed 20261226)

Maximize `Lights turned off` on Lights Off level `p04_5x5_classic_cross` (seed 20261226) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-lightsoff-solver-p04-5x5-classic-cross` | `ext_js_lightsoff_solver` / `p04_5x5_classic_cross` (seed `20261226`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_lightsoff_solver/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Lights turned off` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `21.0` (`baseline_chase_lights`) -> `25` (`9` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_lightsoff_solver","level_id":"p04_5x5_classic_cross","rng_seed":20261226,"actions":[...]}
```
- **Actions**: Toggle cell actions `[row, col]` or cell indices per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
