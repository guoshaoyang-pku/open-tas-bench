# tower_of_hanoi (hanoi-4p-7d)

Optimize tower_of_hanoi level `hanoi-4p-7d` (seed 0) to match or beat the verified reference solution.

## Spec
- **Task / Game**: `tasbench-w7-env-tower-of-hanoi-hanoi-4p-7d` | `tower_of_hanoi` / `hanoi-4p-7d` (seed `0`, `1.0 Hz`)
- **Kernel**: `harness.envs.tower_of_hanoi` (`TowerOfHanoiEnv`) via `harbor/runtime/evaluator.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1300.0` (`recursive_legal_random`) -> `25.0` (`25` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tower_of_hanoi","level_id":"hanoi-4p-7d","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[src_peg, dst_peg]` transfers (`src_peg, dst_peg in 0..2`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
