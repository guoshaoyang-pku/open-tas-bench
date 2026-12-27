# Shogi (Shogi.js): tsume5_rook_gold (seed 20261226)

Maximize `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` on Shogi (Shogi.js) level `tsume5_rook_gold` (seed 20261226) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-shogi-tsume5-rook-gold` | `ext_js_shogi` / `tsume5_rook_gold` (seed `20261226`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_shogi/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`greedy_d1`) -> `199` (`1` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_shogi","level_id":"tsume5_rook_gold","rng_seed":20261226,"actions":[...]}
```
- **Actions**: USI Shogi move strings (e.g. `"7g7f"`, `"5d5c+"`, `"G*5b"`) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
