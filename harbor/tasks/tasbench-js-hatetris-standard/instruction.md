# JS HATETRIS Adversarial 10x20 Line Clears

Maximize cleared lines against the adversarial HATETRIS piece generator (well 10x20, bar 4).

## Spec
- **Task / Game**: `tasbench-js-hatetris-standard` | `ext_js_hatetris` / `hatetris_standard_10x20_bar4` (seed `0`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_hatetris/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Lines cleared under canonical adversarial Hatetris AI (higher is better)` (higher is better); continuous score
- **Baseline / Target**: `1` (`baseline_greedy`) -> `39` (`1743` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_hatetris","level_id":"hatetris_standard_10x20_bar4","rng_seed":0,"actions":[...]}
```
- **Actions**: List of input characters in `{"L","R","U","D"}` replayed on the Node.js `ext_js_hatetris` engine.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
