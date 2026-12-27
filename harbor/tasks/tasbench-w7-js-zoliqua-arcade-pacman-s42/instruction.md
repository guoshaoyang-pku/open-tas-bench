# ZoliQua Arcade Pac-Man (seed 42)

Clear level 1 with zero deaths on ZoliQua Arcade Pac-Man (seed 42).

## Spec
- **Task / Game**: `tasbench-w7-js-zoliqua-arcade-pacman-s42` | `ext_js_zoliqua_arcade_pacman` / `pacman_level1_0death_fast` (seed `42`, `7 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_zoliqua_arcade/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; target level 1 cleared, 0 deaths; upstream has no RNG)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_noop`) -> `5820` (`422` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_zoliqua_arcade_pacman","level_id":"pacman_level1_0death_fast","rng_seed":42,"actions":[...]}
```
- **Actions**: Per-tick integer direction codes (`0..4`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
