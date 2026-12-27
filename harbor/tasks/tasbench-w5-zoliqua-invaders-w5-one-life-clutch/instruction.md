# Zoliqua Invaders: w5_one_life_clutch (seed 202605)

Maximize `Score (pts)` on Zoliqua Invaders level `w5_one_life_clutch` (seed 202605) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-zoliqua-invaders-w5-one-life-clutch` | `ext_ts_zoliqua_invaders` / `w5_one_life_clutch` (seed `202605`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_zoliqua_invaders/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (pts)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `430.0` (`baseline_sweep_fire_v1`) -> `1090` (`2329` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_zoliqua_invaders","level_id":"w5_one_life_clutch","rng_seed":202605,"actions":[...]}
```
- **Actions**: Per-tick arcade input tokens (`L`, `R`, `F`, `LF`, `RF`, `N`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
