# Hnefatafl / Brandubh / Tablut: tablut_9x9_attacker_tactical (seed 202)

Maximize `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` on Hnefatafl / Brandubh / Tablut level `tablut_9x9_attacker_tactical` (seed 202) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-tafl-tablut-9x9-attacker-tactical` | `ext_ts_tafl` / `tablut_9x9_attacker_tactical` (seed `202`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_tafl/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus ply & material margin; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`synthetic_draw_baseline`) -> `1042` (`1` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_tafl","level_id":"tablut_9x9_attacker_tactical","rng_seed":202,"actions":[...]}
```
- **Actions**: Move strings `"<A|D>:<r1>,<c1>-><r2>,<c2>"` per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
