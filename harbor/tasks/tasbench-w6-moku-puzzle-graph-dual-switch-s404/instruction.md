# Moku Graph Puzzle: graph_dual_switch_s404 (seed 404)

Minimize `Graph Edge Commits` on Moku Graph Puzzle level `graph_dual_switch_s404` (seed 404) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-moku-puzzle-graph-dual-switch-s404` | `ext_ts_moku_puzzle` / `graph_dual_switch_s404` (seed `404`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_moku_puzzle/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Graph Edge Commits` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `9.0` (`baseline_greedy_dfs_v1`) -> `6` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_moku_puzzle","level_id":"graph_dual_switch_s404","rng_seed":404,"actions":[...]}
```
- **Actions**: Graph edge commit strings `"n<u>--to_<v>-->n<v>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
