# Marble Race (ThorVG): seed101_m9_short_6m (seed 101)

Minimize `finish_time_s (lower_is_better)` on Marble Race (ThorVG) level `seed101_m9_short_6m_tas` (seed 101) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-marble-race-seed101-m9-short-6m` | `ext_js_marble_race` / `seed101_m9_short_6m_tas` (seed `101`, `240 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_marble_race/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `finish_time_s (lower_is_better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `16.704167` (`upstream_default_drop`) -> `15.345833` (`3683` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_marble_race","level_id":"seed101_m9_short_6m_tas","rng_seed":101,"actions":[...]}
```
- **Actions**: Release plan objects (`select_release_slot`, `release_marble`) controlling target marble slot and drop tick.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
