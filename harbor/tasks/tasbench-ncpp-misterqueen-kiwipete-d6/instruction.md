# MisterQueen C99 Chess kiwipete-d6

Reproduce the winning principal variation (95 cp) on `Kiwipete out-of-book tactical search (d6)` via native C99 `misterqueen`.

## Spec
- **Task / Game**: `tasbench-ncpp-misterqueen-kiwipete-d6` | `ext_c_chess_misterqueen` / `kiwipete-perft-tactical-d6` (seed `0`, `0.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_chess_misterqueen/bin/misterqueen` (shared precompiled arm64 native binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary` (`c_precompiled`)
- **Metric**: `centipawn_eval` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`zero_eval_baseline`) -> `95` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_chess_misterqueen","level_id":"kiwipete-perft-tactical-d6","rng_seed":0,"actions":[...]}
```
- **Actions**: List of UCI principal-variation move strings (e.g. `"g3g6"`) verified against precompiled arm64 C99 `misterqueen`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
