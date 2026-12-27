# Native C Pacman 153x38 First-to-100 Race

Race the opponent to 100 food points in the 153x38 headless C Pacman arena (seed 42).

## Spec
- **Task / Game**: `tasbench-c-pacman` | `ext_c_pacman` / `arena-153x38-first-to-100` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_pacman/bin/pacman_headless` (shared native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `player_score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_noop`) -> `100` (`184` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_pacman","level_id":"arena-153x38-first-to-100","rng_seed":42,"actions":[...]}
```
- **Actions**: List of per-tick direction characters in `{"U","D","L","R","N"}` (up to 2,000 ticks).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
