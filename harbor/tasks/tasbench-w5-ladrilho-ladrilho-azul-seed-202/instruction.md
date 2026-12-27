# Ladrilho (Azul): ladrilho_azul_seed_202 (seed 202)

Maximize `Score` on Ladrilho (Azul) level `ladrilho_azul_seed_202` (seed 202) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-ladrilho-ladrilho-azul-seed-202` | `ext_ts_ladrilho` / `ladrilho_azul_seed_202` (seed `202`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_ladrilho/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `37.0` (`baseline_greedy_v1`) -> `69` (`53` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_ladrilho","level_id":"ladrilho_azul_seed_202","rng_seed":202,"actions":[...]}
```
- **Actions**: Azul factory/center tile draft and pattern-line placement actions.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
