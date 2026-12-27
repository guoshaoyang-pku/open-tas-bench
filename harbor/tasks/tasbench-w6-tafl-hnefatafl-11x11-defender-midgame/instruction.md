# Hnefatafl / Brandubh / Tablut: hnefatafl_11x11_defender_midgame (seed 301)

Maximize `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` on Hnefatafl / Brandubh / Tablut level `hnefatafl_11x11_defender_midgame` (seed 301) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-tafl-hnefatafl-11x11-defender-midgame` | `ext_ts_tafl` / `hnefatafl_11x11_defender_midgame` (seed `301`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_tafl/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-13.0` (`baseline_greedy_d1_v1`) -> `1024` (`11` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_tafl","level_id":"hnefatafl_11x11_defender_midgame","rng_seed":301,"actions":[...]}
```
- **Actions**: Move strings `"<A|D>:<r1>,<c1>-><r2>,<c2>"` per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
