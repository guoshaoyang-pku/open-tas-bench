# Quoridor (Ethexreal): q06_south_behind_tempo (seed 20261226)

Maximize `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` on Quoridor (Ethexreal) level `q06_south_behind_tempo` (seed 20261226) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-ethexreal-quoridor-q06-south-behind-tempo` | `ext_js_ethexreal_quoridor` / `q06_south_behind_tempo` (seed `20261226`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_ethexreal_quoridor/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-188.0` (`baseline_rush`) -> `161` (`39` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_ethexreal_quoridor","level_id":"q06_south_behind_tempo","rng_seed":20261226,"actions":[...]}
```
- **Actions**: Pawn move or wall placement notation (`h`/`v`) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
