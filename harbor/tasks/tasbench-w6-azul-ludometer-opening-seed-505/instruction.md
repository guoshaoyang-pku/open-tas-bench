# Azul (Ludometer): opening_seed_505 (seed 505)

Maximize `Final score margin (P0 - P1, higher is better)` on Azul (Ludometer) level `opening_seed_505` (seed 505) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-azul-ludometer-opening-seed-505` | `ext_js_azul_ludometer` / `opening_seed_505` (seed `505`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_azul_ludometer/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Final score margin (P0 - P1, higher is better)` (higher is better); continuous score
- **Baseline / Target**: `-49.0` (`baseline_greedy_v1`) -> `-21` (`24` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_azul_ludometer","level_id":"opening_seed_505","rng_seed":505,"actions":[...]}
```
- **Actions**: Turn action strings `P<0|1>:<F0..F4|C>:<color>:<L1..L5|FL>`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
