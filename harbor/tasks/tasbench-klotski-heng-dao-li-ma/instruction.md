# Klotski Heng-Dao-Li-Ma 116-Move Optimal Escape

Escape the 2x2 Cao Cao block on Heng-Dao-Li-Ma in minimal single-step slides (lower is better).

## Spec
- **Task / Game**: `tasbench-klotski-heng-dao-li-ma` | `klotski` / `heng-dao-li-ma` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/klotski.py` (`KlotskiEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1250.0` (`random_baseline`) -> `116.0` (`116` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"klotski","level_id":"heng-dao-li-ma","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[piece_idx, dir]` pairs (`piece_idx in 0..9`, `dir in {"U","D","L","R"}`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
