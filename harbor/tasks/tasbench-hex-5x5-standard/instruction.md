# Hex 5x5 Deterministic Connection Win

Connect opposite edges on the 5x5 Hex board faster than the deterministic opponent (seed 42).

## Spec
- **Task / Game**: `tasbench-hex-5x5-standard` | `hex_5x5` / `standard_5x5` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/hex_5x5.py` (`Hex5x5Env`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-990.0` (`random_baseline`) -> `991.0` (`9` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"hex_5x5","level_id":"standard_5x5","rng_seed":42,"actions":[...]}
```
- **Actions**: List of flattened cell indices `r * 5 + c` in `0..24`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
