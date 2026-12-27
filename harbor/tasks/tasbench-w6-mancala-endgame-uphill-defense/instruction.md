# Mancala (Boisedude): endgame_uphill_defense (seed 808)

Maximize `Final stone margin (P1 store - P2 store, higher is better)` on Mancala (Boisedude) level `endgame_uphill_defense` (seed 808) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-mancala-endgame-uphill-defense` | `ext_js_mancala` / `endgame_uphill_defense` (seed `808`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_mancala/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Final stone margin (P1 store - P2 store, higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-8.0` (`baseline_greedy_d1_v1`) -> `-4` (`5` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_mancala","level_id":"endgame_uphill_defense","rng_seed":808,"actions":[...]}
```
- **Actions**: Pit selection strings `"P1:<pit>"` or `"P2:<pit>"` in turn order.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
