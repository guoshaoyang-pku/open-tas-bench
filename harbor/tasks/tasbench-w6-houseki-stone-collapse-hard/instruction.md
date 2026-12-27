# Houseki Puzzle Suite: stone_collapse_hard (seed 202)

Maximize `Score (Stone Collapse clear-all, higher better)` on Houseki Puzzle Suite level `stone_collapse_hard` (seed 202) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-houseki-stone-collapse-hard` | `ext_js_houseki` / `stone_collapse_hard` (seed `202`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_houseki/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (Stone Collapse clear-all, higher better)` (higher is better); continuous score
- **Baseline / Target**: `150.0` (`houseki_baseline_first_legal`) -> `1400` (`13` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_houseki","level_id":"stone_collapse_hard","rng_seed":202,"actions":[...]}
```
- **Actions**: Engine-specific action objects (`swap`, paired `select`, or `left`/`right`/`rotate-clockwise`/`hard-drop`/`set-floor-override`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
