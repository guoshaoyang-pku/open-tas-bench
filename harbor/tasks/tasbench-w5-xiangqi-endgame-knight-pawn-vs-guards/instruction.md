# Xiangqi (Chinese Chess): endgame_knight_pawn_vs_guards (seed 20260501)

Maximize `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` on Xiangqi (Chinese Chess) level `endgame_knight_pawn_vs_guards` (seed 20260501) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-xiangqi-endgame-knight-pawn-vs-guards` | `ext_js_xiangqi` / `endgame_knight_pawn_vs_guards` (seed `20260501`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_xiangqi/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Outcome score (win=200-plies, draw=0, loss=-(200-plies))` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0.0` (`baseline_greedy_d1`) -> `197` (`3` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_xiangqi","level_id":"endgame_knight_pawn_vs_guards","rng_seed":20260501,"actions":[...]}
```
- **Actions**: Xiangqi coordinate move strings per ply.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
