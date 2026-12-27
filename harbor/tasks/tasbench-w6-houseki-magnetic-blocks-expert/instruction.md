# Houseki Puzzle Suite: magnetic_blocks_expert (seed 302)

Maximize `Score (Magnetic Blocks clear-targets, higher better)` on Houseki Puzzle Suite level `magnetic_blocks_expert` (seed 302) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-houseki-magnetic-blocks-expert` | `ext_js_houseki` / `magnetic_blocks_expert` (seed `302`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_houseki/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (Magnetic Blocks clear-targets, higher better)` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`houseki_baseline_first_legal`) -> `170` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_houseki","level_id":"magnetic_blocks_expert","rng_seed":302,"actions":[...]}
```
- **Actions**: Engine-specific action objects (`swap`, paired `select`, or `left`/`right`/`rotate-clockwise`/`hard-drop`/`set-floor-override`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
