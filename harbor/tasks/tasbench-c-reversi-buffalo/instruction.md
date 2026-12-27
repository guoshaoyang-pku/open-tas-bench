# Reversi-C C11 Buffalo Match

Defeat the fixed Reversi opponent from opening `buffalo_6ply` with maximal disc margin in source-compiled C11 `reversi-c`.

## Spec
- **Task / Game**: `tasbench-c-reversi-buffalo` | `ext_c_reversi_c` / `buffalo_6ply` (seed `1007`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_reversi_c/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `disc_margin_score (win: 200+margin, draw: 0, loss: -200+margin)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-252.0` (`ext_c_reversi_c_baseline_greedy`) -> `259` (`57` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_reversi_c","level_id":"buffalo_6ply","rng_seed":1007,"actions":[...]}
```
- **Actions**: List of Reversi ply dicts `{p, sq, flips, d, eval, nodes}` verified via source-compiled C11 `reversi-c`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
