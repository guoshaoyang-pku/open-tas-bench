# Latent Sokoban C++17 proc_8x8_2crate_s202

Find an exact-optimal `14`-move solution (beating greedy baseline `16` moves) on 8x8 Sokoban `proc_8x8_2crate_s202` in source-compiled C++17 `latent-sokoban`.

## Spec
- **Task / Game**: `tasbench-ncpp-latent-soko-2crate-s202` | `ext_cpp_latent_sokoban` / `proc_8x8_2crate_s202` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_cpp_latent_sokoban/` (compiled on demand from vendored C++ source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled` (`cpp_source_compiled`)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `16.0` (`baseline_greedy_w5.0`) -> `14` (`14` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_cpp_latent_sokoban","level_id":"proc_8x8_2crate_s202","rng_seed":0,"actions":[...]}
```
- **Actions**: List of single-character Sokoban move tokens in `{"u","d","l","r","U","D","L","R"}` live-replayed via source-compiled C++17 `harness.cpp`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_cpp.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
