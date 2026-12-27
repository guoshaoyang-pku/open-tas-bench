# ext_js_jeantimex_klotski (hrd_01_heng_dao_li_ma)

Solve/optimize ext_js_jeantimex_klotski level `hrd_01_heng_dao_li_ma` (seed 42) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-jeantimex-klotski-hrd-01-heng-dao-li-ma` | `ext_js_jeantimex_klotski` / `hrd_01_heng_dao_li_ma` (seed `42`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_jeantimex_klotski/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `moves_to_solve` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `281.0` (`baseline_greedy_dfs_20k`) -> `116` (`116` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_jeantimex_klotski","level_id":"hrd_01_heng_dao_li_ma","rng_seed":42,"actions":[...]}
```
- **Actions**: Block slide moves (`<block><dir>`) per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
