# JS Star Defender 3-Wave Zero-Death Clear

Clear 3 medium-difficulty Star Defender waves (seed 42) while maximizing score.

## Spec
- **Task / Game**: `tasbench-js-star-defender-3waves` | `ext_js_star_defender` / `medium_3waves_0death_fast` (seed `42`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_star_defender/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Score (higher is better; target 3 waves cleared, 0 deaths)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `0` (`baseline_noop`) -> `18000` (`3986` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_star_defender","level_id":"medium_3waves_0death_fast","rng_seed":42,"actions":[...]}
```
- **Actions**: List of 60 Hz action tokens in `{".","L","R","F","LF","RF"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
