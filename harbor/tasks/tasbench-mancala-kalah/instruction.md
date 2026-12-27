# Mancala Kalah 6x4 Stone Margin Optimization

Maximize final store stone margin against the deterministic Kalah opponent (seed 42).

## Spec
- **Task / Game**: `tasbench-mancala-kalah` | `mancala` / `kalah_6x4` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/mancala.py` (`MancalaEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score_delta` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-12.0` (`random_baseline`) -> `26.0` (`29` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"mancala","level_id":"kalah_6x4","rng_seed":42,"actions":[...]}
```
- **Actions**: List of player pit indices in `0..5`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
