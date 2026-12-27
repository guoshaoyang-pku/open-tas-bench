# PvZ Rhythm Micro No-Cob CH6 Ice Timing

Clear the No-Cob CH6 Ice-Shroom rhythm cycle at 100 Hz with high window-hit timing score.

## Spec
- **Task / Game**: `tasbench-pvz-rhythm-no-cob-ice` | `pvz_rhythm_micro` / `no_cob_ch6_ice` (seed `42`, `100 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/pvz_rhythm_micro.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-125.0` (`baseline_reactive`) -> `577.5` (`8586` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"pvz_rhythm_micro","level_id":"no_cob_ch6_ice","rng_seed":42,"actions":[...]}
```
- **Actions**: List of timed event dicts `{tick_cs, action, row, col}` at 100 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
