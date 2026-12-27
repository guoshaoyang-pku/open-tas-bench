# Connect-Bot C11 Diagonal Match

Win Connect-4 opening `diagonal_6ply` rapidly against the fixed opponent in source-compiled C `connect-bot`.

## Spec
- **Task / Game**: `tasbench-c-connectbot-diagonal` | `ext_c_connect_bot` / `diagonal_6ply` (seed `2007`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_connect_bot/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `outcome_score (win: 100-plies, draw: 0, loss: -100+plies)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-88.0` (`ext_c_connect_bot_baseline_greedy_d1`) -> `77` (`23` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_connect_bot","level_id":"diagonal_6ply","rng_seed":2007,"actions":[...]}
```
- **Actions**: List of 1-indexed Connect-4 column integers in `1..7` verified via source-compiled C `connect-bot`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
