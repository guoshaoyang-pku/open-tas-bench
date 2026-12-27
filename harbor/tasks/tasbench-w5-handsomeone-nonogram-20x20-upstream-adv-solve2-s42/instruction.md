# Nonogram (Handsomeone): 20x20-upstream_adv_solve2_20x20 (seed 42)

Minimize `Strokes (zero-mistake, lower is better)` on Nonogram (Handsomeone) level `20x20-upstream_adv_solve2_20x20` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-handsomeone-nonogram-20x20-upstream-adv-solve2-s42` | `ext_js_handsomeone_nonogram` / `20x20-upstream_adv_solve2_20x20` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_handsomeone_nonogram/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Strokes (zero-mistake, lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `73.0` (`baseline_line_prop`) -> `55` (`55` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_handsomeone_nonogram","level_id":"20x20-upstream_adv_solve2_20x20","rng_seed":42,"actions":[...]}
```
- **Actions**: Row/column fill or mark action tokens per step.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
