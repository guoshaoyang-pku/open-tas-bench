# Tower of Hanoi 3-Peg 7-Disk Optimal Transfers

Transfer all 7 disks from peg 0 to peg 2 in the minimum 127 legal moves (lower is better).

## Spec
- **Task / Game**: `tasbench-tower-of-hanoi-7d` | `tower_of_hanoi` / `hanoi-3p-7d` (seed `0`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/tower_of_hanoi.py` (`TowerOfHanoiEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1300.0` (`recursive_legal_random`) -> `127.0` (`127` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"tower_of_hanoi","level_id":"hanoi-3p-7d","rng_seed":0,"actions":[...]}
```
- **Actions**: List of `[src_peg, dst_peg]` transfers (`src_peg, dst_peg in 0..2`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
