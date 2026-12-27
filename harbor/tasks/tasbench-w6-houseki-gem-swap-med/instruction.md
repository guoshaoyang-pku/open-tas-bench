# Houseki Puzzle Suite: gem_swap_med (seed 101)

Maximize `Score (Gem Swap challenge, higher better; clear bonus)` on Houseki Puzzle Suite level `gem_swap_med` (seed 101) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-houseki-gem-swap-med` | `ext_js_houseki` / `gem_swap_med` (seed `101`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_houseki/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (Gem Swap challenge, higher better; clear bonus)` (higher is better); continuous score
- **Baseline / Target**: `240.0` (`houseki_baseline_first_legal`) -> `530` (`2` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_houseki","level_id":"gem_swap_med","rng_seed":101,"actions":[...]}
```
- **Actions**: Engine-specific action objects (`swap`, paired `select`, or `left`/`right`/`rotate-clockwise`/`hard-drop`/`set-floor-override`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
