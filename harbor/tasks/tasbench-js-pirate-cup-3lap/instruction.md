# JS Pirate Cup 4-Player 3-Lap Race Win

Win the 4-player 3-lap Pirate Cup race (seed 42) in minimal turns (lower is better).

## Spec
- **Task / Game**: `tasbench-js-pirate-cup-3lap` | `ext_js_pirate_cup` / `pirate_cup_4p_3lap` (seed `42`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_pirate_cup/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `turns_to_finish (lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `23` (`baseline_ai_racer`) -> `9` (`147` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_pirate_cup","level_id":"pirate_cup_4p_3lap","rng_seed":42,"actions":[...]}
```
- **Actions**: List of Player-1 turn commands (`SUBMIT:<spd>`, `MOVE:<dir>`, `FLOG:<0|1>`, `PASS`, `END_TURN`, etc.).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
