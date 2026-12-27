# Quoridor AI (TS): opening_p0_standard (seed 101)

Maximize `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply, wall & distance margin; higher is better)` on Quoridor AI (TS) level `opening_p0_standard` (seed 101) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-quoridor-ai-opening-p0-standard` | `ext_ts_quoridor_ai` / `opening_p0_standard` (seed `101`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_quoridor_ai/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply, wall & distance margin; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-978.0` (`baseline_greedy_nowall_v1`) -> `1065` (`22` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_quoridor_ai","level_id":"opening_p0_standard","rng_seed":101,"actions":[...]}
```
- **Actions**: Pawn move or wall placement action strings per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
