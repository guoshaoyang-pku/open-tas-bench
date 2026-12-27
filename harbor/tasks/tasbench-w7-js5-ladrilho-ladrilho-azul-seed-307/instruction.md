# ext_ts_ladrilho (ladrilho_azul_seed_307)

Solve/optimize ext_ts_ladrilho level `ladrilho_azul_seed_307` (seed 307) to match or beat the verified TAS solution.

## Spec
- **Task / Game**: `tasbench-w7-js5-ladrilho-ladrilho-azul-seed-307` | `ext_ts_ladrilho` / `ladrilho_azul_seed_307` (seed `307`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_ladrilho/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `52.0` (`baseline_greedy_v1`) -> `54` (`51` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_ladrilho","level_id":"ladrilho_azul_seed_307","rng_seed":307,"actions":[...]}
```
- **Actions**: Azul factory/center tile draft and pattern-line placement actions.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave7.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
