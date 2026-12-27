# Py Peg Solitaire AI: twin_wing_19

Reach the target peg configuration to earn the +1000 solve bonus plus pegs removed. Level: `twin_wing_19` (seed 707).

## Spec
- **Task / Game**: `tasbench-py-peg-solitaire-ai-twin-wing-19` | `ext_py_peg_solitaire_ai` / `twin_wing_19_tas` (seed `707`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_peg_solitaire_ai/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `goal_bonus_plus_pegs_removed (goal_bonus=+1000, +1_per_peg_removed)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10` (`baseline_greedy_first_move`) -> `1018` (`18` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_peg_solitaire_ai","level_id":"twin_wing_19_tas","rng_seed":707,"actions":[...]}
```
- **Actions**: List of indexed jump dicts `{"i": int, "from": [r, c], "over": [r, c], "to": [r, c], "dir": "N|S|E|W"}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
