# Py Peg Solitaire (English Cross): midgame_20peg

Minimize remaining pegs on the English Cross board (1 peg in center hole = solved). Level: `midgame_20peg` (seed 0).

## Spec
- **Task / Game**: `tasbench-py-peg-solitaire-midgame-20peg` | `ext_py_peg_solitaire` / `midgame_20peg_tas` (seed `0`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_py_peg_solitaire/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `final_pegs_remaining (minimize remaining pegs; 1 in center = solved)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `2` (`baseline_dfs_canonical`) -> `1` (`19` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_py_peg_solitaire","level_id":"midgame_20peg_tas","rng_seed":0,"actions":[...]}
```
- **Actions**: List of jump dicts `{"from": int, "over": int, "to": int}` on the 33-hole English board.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
