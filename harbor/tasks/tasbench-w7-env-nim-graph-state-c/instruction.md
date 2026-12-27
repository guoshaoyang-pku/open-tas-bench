# nim_graph (state-c)

Optimize nim_graph level `state-c` (seed 42) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-nim-graph-state-c` | `nim_graph` / `state-c` (seed `42`, `1.0 Hz`)
- **Kernel**: `harness.envs.nim_graph` (`EnvNimGraph`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Win (1=win, 0=loss; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`random_legal_baseline`) -> `1.0` (`10` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"nim_graph","level_id":"state-c","rng_seed":42,"actions":[...]}
```
- **Actions**: List of `[heap_idx, take_count]` pairs (`heap_idx in 0..2`, `take_count >= 1`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
