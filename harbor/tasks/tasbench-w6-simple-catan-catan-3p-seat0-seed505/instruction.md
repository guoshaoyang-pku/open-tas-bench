# Simple Catan: catan_3p_seat0_seed505 (seed 505)

Maximize `Catan outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus VP margin*50, speed bonus on win, and pip production margin; higher is better)` on Simple Catan level `catan_3p_seat0_seed505` (seed 505) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-simple-catan-catan-3p-seat0-seed505` | `ext_ts_simple_catan` / `catan_3p_seat0_seed505` (seed `505`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_simple_catan/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Catan outcome score (+1000 win bonus, -1000 loss penalty, 0 draw, plus VP margin*50, speed bonus on win, and pip production margin; higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-1444.0` (`baseline_greedy_v1`) -> `-1351` (`11` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_simple_catan","level_id":"catan_3p_seat0_seed505","rng_seed":505,"actions":[...]}
```
- **Actions**: Color-prefixed Catan action strings (`"R:S:<node>"`, `"R:R:<edge>"`, `"R:C:<node>"`, `"R:T:<g>><r>@<ratio>"`, `"R:ROLL"`, `"R:END"`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
