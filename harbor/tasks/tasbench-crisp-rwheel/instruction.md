# Crisp C11 Rwheel (30s Standard)

Maximize 60 Hz Crisp C11 arcade score on `ext_crisp_c_rwheel` (seed 42, 1800 frames).

## Spec
- **Task / Game**: `tasbench-crisp-rwheel` | `ext_crisp_c_rwheel` / `default` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_crisp_c/bin/rwheel` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`baseline_noop`) -> `6.0` (`360` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_crisp_c_rwheel","level_id":"default","rng_seed":42,"actions":[...]}
```
- **Actions**: Run-length encoded `[start_frame, duration, button_mask]` triples (`0<=start<1800`, `0<=mask<=63`: a=1,b=2,D=4,U=8,R=16,L=32).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
