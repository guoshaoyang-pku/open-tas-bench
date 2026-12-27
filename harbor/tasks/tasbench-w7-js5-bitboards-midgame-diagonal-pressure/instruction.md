# ext_js_bitboards (midgame_diagonal_pressure)

Solve/optimize ext_js_bitboards level `midgame_diagonal_pressure` (seed 20260501) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-bitboards-midgame-diagonal-pressure` | `ext_js_bitboards` / `midgame_diagonal_pressure` (seed `20260501`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_bitboards/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (win=100-plies, draw=0, loss=-(100-plies))` (higher is better); continuous score
- **Baseline / Target**: `-76.0` (`baseline_greedy_c1`) -> `-74` (`26` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_bitboards","level_id":"midgame_diagonal_pressure","rng_seed":20260501,"actions":[...]}
```
- **Actions**: Bitboard move integers/strings per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
