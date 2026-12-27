# Clash Perfect Micro Two-Card Runner Combo

Execute a synchronized 2-card defensive combo with 0 tower damage (score = 1000.0).

## Spec
- **Task / Game**: `tasbench-clash-runner-combo` | `clash_perfect_micro` / `runner_two_card_combo` (seed `0`, `20 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/clash_perfect_micro.py` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `1000.0` (`naive_bruteforce_baseline`) -> `1000.0` (`165` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"clash_perfect_micro","level_id":"runner_two_card_combo","rng_seed":0,"actions":[...]}
```
- **Actions**: Two-element list of timed `{tick, card, x, y}` dicts (`cannon_analog` + `snowball_reset_analog`).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
