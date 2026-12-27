# Klotski / Huarong Dao: hrd_05_xiao_yan_chu_chao (seed 42)

Minimize `moves_to_solve` on Klotski / Huarong Dao level `hrd_05_xiao_yan_chu_chao` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-jeantimex-klotski-hrd-05-xiao-yan-chu-chao` | `ext_js_jeantimex_klotski` / `hrd_05_xiao_yan_chu_chao` (seed `42`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_jeantimex_klotski/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9999.0` (`baseline_greedy_dfs_20k`) -> `134` (`134` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_jeantimex_klotski","level_id":"hrd_05_xiao_yan_chu_chao","rng_seed":42,"actions":[...]}
```
- **Actions**: Block slide moves (`<block><dir>`) per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
