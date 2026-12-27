# Py 15-Puzzle (gliderkite): full_mix_46

Solve the 4x4 15-puzzle in minimal moves to maximize `1000 - moves`. Level: `full_mix_46` (seed 808).

## Spec
- **Task / Game**: `tasbench-py-gliderkite-puzzle15-full-mix-46` | `ext_py_gliderkite_puzzle15` / `full_mix_46_tas` (seed `808`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_gliderkite_puzzle15/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `solve_score (1000-moves if solved, else max(0, 100-final_manhattan))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `85` (`baseline_greedy_manhattan`) -> `968` (`32` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_gliderkite_puzzle15","level_id":"full_mix_46_tas","rng_seed":808,"actions":[...]}
```
- **Actions**: List of tile-slide dicts `{"i": int, "tile": int, "from_idx": int, "to_idx": int}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
