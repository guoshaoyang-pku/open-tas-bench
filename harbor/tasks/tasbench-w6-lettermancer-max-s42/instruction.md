# Lettermancer: standard_3acts_apprentice (tas_max_score_v2, seed 42)

Maximize `Run Score (higher is better; v2 score-optimized 3-act clear, verifyRun ok)` on Lettermancer level `standard_3acts_apprentice` (seed 42) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-lettermancer-max-s42` | `ext_js_lettermancer` / `standard_3acts_apprentice` (seed `42`, `200 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_lettermancer/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Run Score (higher is better; v2 score-optimized 3-act clear, verifyRun ok)` (higher is better); continuous score
- **Baseline / Target**: `5457.0` (`baseline_sim75`) -> `9806` (`1588` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_lettermancer","level_id":"standard_3acts_apprentice","rng_seed":42,"actions":[...]}
```
- **Actions**: Lettermancer RunMachine action objects (`{"t":"door",...}`, `{"t":"key",...}`, etc.).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
