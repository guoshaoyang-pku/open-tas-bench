# Mancala (Boisedude): opening_standard (seed 101)

Maximize `Final stone margin (P1 store - P2 store, higher is better)` on Mancala (Boisedude) level `opening_standard` (seed 101) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-mancala-opening-standard` | `ext_js_mancala` / `opening_standard` (seed `101`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_mancala/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Final stone margin (P1 store - P2 store, higher is better)` (higher is better); continuous score
- **Baseline / Target**: `12.0` (`baseline_greedy_d1_v1`) -> `32` (`20` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_mancala","level_id":"opening_standard","rng_seed":101,"actions":[...]}
```
- **Actions**: Pit selection strings `"P1:<pit>"` or `"P2:<pit>"` in turn order.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
