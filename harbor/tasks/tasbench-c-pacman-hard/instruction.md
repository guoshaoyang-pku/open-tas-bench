# Native C Pacman Hard 10-Round Endurance Gauntlet

Maximize cumulative score across the 10-round sudden-death C Pacman endurance gauntlet (base seed 42).

## Spec
- **Task / Game**: `tasbench-c-pacman-hard` | `ext_c_pacman_hard` / `gauntlet-10r-1000pts-sudden-death-153x38` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_pacman/bin/pacman_headless` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `cumulative_player_score` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`baseline_noop`) -> `690` (`1440` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_pacman_hard","level_id":"gauntlet-10r-1000pts-sudden-death-153x38","rng_seed":42,"actions":[...]}
```
- **Actions**: Flat list of per-tick characters in `{"U","D","L","R","N"}` concatenated across sudden-death rounds (budget 2,000 ticks).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
