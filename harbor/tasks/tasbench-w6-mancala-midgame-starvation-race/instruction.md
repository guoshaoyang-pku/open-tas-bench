# Mancala (Boisedude): midgame_starvation_race (seed 505)

Maximize `Final stone margin (P1 store - P2 store, higher is better)` on Mancala (Boisedude) level `midgame_starvation_race` (seed 505) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-mancala-midgame-starvation-race` | `ext_js_mancala` / `midgame_starvation_race` (seed `505`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_mancala/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Final stone margin (P1 store - P2 store, higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-10.0` (`baseline_greedy_d1_v1`) -> `0` (`6` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_mancala","level_id":"midgame_starvation_race","rng_seed":505,"actions":[...]}
```
- **Actions**: Pit selection strings `"P1:<pit>"` or `"P2:<pit>"` in turn order.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
