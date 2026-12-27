# Panel Attack Micro 6x12 Chain Score

Maximize panel clear and combo score on the 6x12 Panel Attack board (seed 42).

## Spec
- **Task / Game**: `tasbench-panel-attack-6x12` | `panel_attack_micro` / `classic-6x12` (seed `42`, `60.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/envs/panel_attack_micro.py` (`PanelAttackMicroEnv`) (shared in `tasbench-base:latest`; read-only)
- **Metric**: `score` (higher is better); continuous score
- **Baseline / Target**: `1041.0` (`chain_heuristic_agent`) -> `1180.0` (`720` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"panel_attack_micro","level_id":"classic-6x12","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tokens in `{"left","right","up","down","swap","raise","noop"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
