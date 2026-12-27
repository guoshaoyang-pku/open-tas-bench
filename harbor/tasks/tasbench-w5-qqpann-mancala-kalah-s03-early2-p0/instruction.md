# Mancala / Kalah: kalah_s03_early2_p0 (seed 1003)

Maximize `mancala_score_margin (agent_stones - opp_stones; win>0, draw=0, loss<0)` on Mancala / Kalah level `kalah_s03_early2_p0_tas_solver` (seed 1003) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-qqpann-mancala-kalah-s03-early2-p0` | `ext_py_qqpann_mancala` / `kalah_s03_early2_p0_tas_solver` (seed `1003`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_qqpann_mancala/` via `harbor/runtime/py_ext_wave5.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `mancala_score_margin (agent_stones - opp_stones; win>0, draw=0, loss<0)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-9.0` (`baseline_max`) -> `2` (`53` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_qqpann_mancala","level_id":"kalah_s03_early2_p0_tas_solver","rng_seed":1003,"actions":[...]}
```
- **Actions**: Pit index integers selecting a legal Kalah sow move.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
