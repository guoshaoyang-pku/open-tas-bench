# Patchwork (Outsidedata): marathon_60_deep (seed 7008)

Maximize `Patchwork score margin (agent_score - opponent_score; higher is better, positive = win)` on Patchwork (Outsidedata) level `marathon_60_deep` (seed 7008) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-patchwork-marathon-60-deep` | `ext_ts_patchwork` / `marathon_60_deep` (seed `7008`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_patchwork/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Patchwork score margin (agent_score - opponent_score; higher is better, positive = win)` (higher is better); continuous score
- **Baseline / Target**: `-69.0` (`baseline_greedy_v1`) -> `67` (`28` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_patchwork","level_id":"marathon_60_deep","rng_seed":7008,"actions":[...]}
```
- **Actions**: Turn strings `"P<0|1>:buy:<slot>#<tileId>@<r>,<c>r<orient>"` or `"P<0|1>:pass-><pos>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
