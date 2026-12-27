# Hnefatafl / Brandubh / Tablut: brandubh_7x7_edge_escape_tactical (seed 103)

Maximize `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` on Hnefatafl / Brandubh / Tablut level `brandubh_7x7_edge_escape_tactical` (seed 103) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-tafl-brandubh-7x7-edge-escape-tactical` | `ext_ts_tafl` / `brandubh_7x7_edge_escape_tactical` (seed `103`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_tafl/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-1036.0` (`baseline_greedy_d1_v1`) -> `1027` (`4` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_tafl","level_id":"brandubh_7x7_edge_escape_tactical","rng_seed":103,"actions":[...]}
```
- **Actions**: Move strings `"<A|D>:<r1>,<c1>-><r2>,<c2>"` per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
