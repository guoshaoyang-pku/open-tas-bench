# Hayao Sokoban 3-Level (seed 42)

Solve all 3 Hayao Sokoban stages (seed 42) in minimum moves.

## Spec
- **Task / Game**: `tasbench-w7-js-hayao-sokoban-s42` | `ext_js_hayao_js_sokoban` / `sokoban_3levels_min_moves` (seed `42`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_hayao_js/` via `harbor/runtime/js_replay_wave7.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (levels_cleared*1000 + (300 - total_moves) when all 3 cleared; higher is better)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_greedy`) -> `3270` (`30` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_hayao_js_sokoban","level_id":"sokoban_3levels_min_moves","rng_seed":42,"actions":[...]}
```
- **Actions**: List of integer directions `0..3`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
