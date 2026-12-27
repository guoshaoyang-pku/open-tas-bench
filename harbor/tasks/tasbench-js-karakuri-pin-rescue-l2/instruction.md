# JS Karakuri Physics Contraption: pin_rescue_l2

Solve the Karakuri physics puzzle in minimal ticks (lower is better). Level: `pin_rescue_l2` (seed 0).

## Spec
- **Task / Game**: `tasbench-js-karakuri-pin-rescue-l2` | `ext_js_karakuri` / `pin_rescue_l2` (seed `0`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_karakuri/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Simulation ticks to clear at 60 Hz fixed timestep (lower is better; exact frame timing & action sequence)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `184` (`baseline_authored`) -> `139` (`139` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_karakuri","level_id":"pin_rescue_l2","rng_seed":0,"actions":[...]}
```
- **Actions**: List of timed commands `"tick=<t> cut rope=<r> link=<l>"` or `"tick=<t> pull pin=<p>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
