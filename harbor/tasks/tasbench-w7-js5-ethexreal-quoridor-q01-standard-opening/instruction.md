# ext_js_ethexreal_quoridor (q01_standard_opening)

Solve/optimize ext_js_ethexreal_quoridor level `q01_standard_opening` (seed 20261226) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-ethexreal-quoridor-q01-standard-opening` | `ext_js_ethexreal_quoridor` / `q01_standard_opening` (seed `20261226`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ethexreal_quoridor/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` (higher is better); continuous score
- **Baseline / Target**: `-186.0` (`baseline_rush`) -> `-136` (`64` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ethexreal_quoridor","level_id":"q01_standard_opening","rng_seed":20261226,"actions":[...]}
```
- **Actions**: Pawn move or wall placement notation (`h`/`v`) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
