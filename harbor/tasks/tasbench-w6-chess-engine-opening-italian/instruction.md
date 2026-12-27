# Chess (js-chess-engine): opening_italian (seed 20261226)

Maximize `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` on Chess (js-chess-engine) level `opening_italian` (seed 20261226) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-chess-engine-opening-italian` | `ext_js_chess_engine` / `opening_italian` (seed `20261226`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_chess_engine/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `-168.0` (`baseline_lv1`) -> `161` (`39` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_chess_engine","level_id":"opening_italian","rng_seed":20261226,"actions":[...]}
```
- **Actions**: 4-character lowercase UCI chess moves (e.g. `"e2e4"`) per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
