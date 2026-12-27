# JS Fantasy Tower Defense: default_s99

Clear all 10 isometric tower-defense waves with high score and minimal leaks. Level: `default_s99` (seed 99).

## Spec
- **Task / Game**: `tasbench-js-fantasy-td-default-s99` | `ext_js_fantasy_td` / `default_s99` (seed `99`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_fantasy_td/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Composite score: cleared(+100k) + zero_leaks(+50k) + lives*5k + kills*100 + gold + max(0,36000-ticks)*10` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `473867` (`baseline_default_bot`) -> `482411` (`14928` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_fantasy_td","level_id":"default_s99","rng_seed":99,"actions":[...]}
```
- **Actions**: List of timed command dicts `{"t": int, "cmd": {"type": ..., ...}}` at 60 Hz.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
