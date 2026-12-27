# Crisp C11 Thunder (30s Standard)

Maximize 60 Hz Crisp C11 arcade score on `ext_crisp_c_thunder` (seed 42, 1800 frames).

## Spec
- **Task / Game**: `tasbench-crisp-thunder` | `ext_crisp_c_thunder` / `default` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_crisp_c/bin/thunder` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `174.0` (`baseline_noop`) -> `284.0` (`1594` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_crisp_c_thunder","level_id":"default","rng_seed":42,"actions":[...]}
```
- **Actions**: Run-length encoded `[start_frame, duration, button_mask]` triples (`0<=start<1800`, `0<=mask<=63`: a=1,b=2,D=4,U=8,R=16,L=32).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
