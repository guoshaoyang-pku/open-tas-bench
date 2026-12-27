# MisterQueen C99 UCI Chess Canonical-10 (d6)

Maximize tactical chess positions solved via native C UCI engine `ext_c_misterqueen` at fixed depth 6.

## Spec
- **Task / Game**: `tasbench-c-misterqueen` | `ext_c_misterqueen` / `canonical-10-tactical-endgame-v1` (seed `42`, `1.0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_misterqueen/` (shared native UCI binary) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `precompiled_arm64_binary`
- **Metric**: `tactics_solved_of_10` (higher is better); continuous score
- **Baseline / Target**: `4.0` (`misterqueen_c99_nobook_depth4`) -> `6` (`823284` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_misterqueen","level_id":"canonical-10-tactical-endgame-v1","rng_seed":42,"actions":[...]}
```
- **Actions**: List of tactical UCI result tokens `"<pos_id>:<bestmove>:<cp|mate>=<val>:[d=<depth>:]n=<nodes>:ok=<0|1>"`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
