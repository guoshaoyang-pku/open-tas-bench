# Peg Solitaire C99 Mini18 Clear

Clear peg solitaire layout `mini_18_hard` onto the target cell in source-compiled C99 `peg-solitaire.c`.

## Spec
- **Task / Game**: `tasbench-c-pegsol-mini18` | `ext_c_peg_solitaire_mevdschee` / `mini_18_hard` (seed `303`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_peg_solitaire_mevdschee/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `score (pegs_cleared + 100 win bonus if solved on target)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `15.0` (`ext_c_peg_solitaire_mevdschee_baseline_greedy_center`) -> `117` (`17` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_peg_solitaire_mevdschee","level_id":"mini_18_hard","rng_seed":303,"actions":[...]}
```
- **Actions**: List of peg jump strings `"<row>,<col><U|D|L|R>"` verified via source-compiled C99 `mevdschee/peg-solitaire.c`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
