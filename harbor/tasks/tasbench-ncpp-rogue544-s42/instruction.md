# Rogue 5.4.4 C Dungeon Descent (1500t, seed 42)

Maximize gold collected (`0` -> `374`) across 1,500 dungeon ticks (seed 42) in unmodified native C `Rogue 5.4.4`.

## Spec
- **Task / Game**: `tasbench-ncpp-rogue544-s42` | `ext_c_rogue544` / `dungeon_amulet_of_yendor` (seed `42`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_rogue544/bin/rogue54` (shared precompiled arm64 native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary` (`c_precompiled`)
- **Metric**: `gold` (higher is better); continuous score
- **Baseline / Target**: `0.0` (`baseline_noop`) -> `374` (`1500` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_rogue544","level_id":"dungeon_amulet_of_yendor","rng_seed":42,"actions":[...]}
```
- **Actions**: List of single-character Rogue 5.4.4 keystrokes (or `"ESC"`) live-replayed via precompiled arm64 `rogue54` PTY.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
