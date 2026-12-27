# PvZ Rhythm Micro PE P6 Cob Cycle

Survive the 100 Hz Pool Endless P6 cycle with zero plant/lawnmower loss and high window-hit timing score.

## Spec
- **Task / Game**: `tasbench-pvz-rhythm-pe-p6` | `pvz_rhythm_micro` / `pe_p6_cycle` (seed `42`, `100 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/pvz_rhythm_micro.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `687.5` (`baseline_reactive`) -> `4847.5` (`5516` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"pvz_rhythm_micro","level_id":"pe_p6_cycle","rng_seed":42,"actions":[...]}
```
- **Actions**: List of timed event dicts `{tick_cs, action, row, col, [slot], [wave_index]}` (`action` in `cob|ice_shroom|doom_shroom|cherry_bomb|jalapeno`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
