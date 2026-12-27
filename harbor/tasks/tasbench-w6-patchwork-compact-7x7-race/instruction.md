# Patchwork (Outsidedata): compact_7x7_race (seed 5006)

Maximize `Patchwork score margin (agent_score - opponent_score; higher is better, positive = win)` on Patchwork (Outsidedata) level `compact_7x7_race` (seed 5006) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-patchwork-compact-7x7-race` | `ext_ts_patchwork` / `compact_7x7_race` (seed `5006`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_patchwork/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Patchwork score margin (agent_score - opponent_score; higher is better, positive = win)` (higher is better); continuous score
- **Baseline / Target**: `22.0` (`baseline_greedy_v1`) -> `49` (`19` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_patchwork","level_id":"compact_7x7_race","rng_seed":5006,"actions":[...]}
```
- **Actions**: Turn strings `"P<0|1>:buy:<slot>#<tileId>@<r>,<c>r<orient>"` or `"P<0|1>:pass-><pos>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
