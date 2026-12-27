# Patchwork (Outsidedata): scarce_leather_duel (seed 6007)

Maximize `Patchwork score margin (agent_score - opponent_score; higher is better, positive = win)` on Patchwork (Outsidedata) level `scarce_leather_duel` (seed 6007) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-patchwork-scarce-leather-duel` | `ext_ts_patchwork` / `scarce_leather_duel` (seed `6007`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_patchwork/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Patchwork score margin (agent_score - opponent_score; higher is better, positive = win)` (higher is better); continuous score
- **Baseline / Target**: `-59.0` (`baseline_greedy_v1`) -> `-3` (`21` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_patchwork","level_id":"scarce_leather_duel","rng_seed":6007,"actions":[...]}
```
- **Actions**: Turn strings `"P<0|1>:buy:<slot>#<tileId>@<r>,<c>r<orient>"` or `"P<0|1>:pass-><pos>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
