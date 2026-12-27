# Peg Solitaire C99 Asymmetric Clear

Clear peg solitaire layout `asymmetric` onto the target cell in source-compiled C99 `peg-solitaire.c`.

## Spec
- **Task / Game**: `tasbench-c-pegsol-asymmetric` | `ext_c_peg_solitaire_mevdschee` / `asymmetric` (seed `606`, `0 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_c_peg_solitaire_mevdschee/` (compiled from vendored C source) (shared in `tasbench-base:latest`; read-only)
- **Portability**: `portable_c_source_compiled`
- **Metric**: `score (pegs_cleared + 100 win bonus if solved on target)` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `29.0` (`ext_c_peg_solitaire_mevdschee_baseline_greedy_center`) -> `137` (`37` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_c_peg_solitaire_mevdschee","level_id":"asymmetric","rng_seed":606,"actions":[...]}
```
- **Actions**: List of peg jump strings `"<row>,<col><U|D|L|R>"` verified via source-compiled C99 `mevdschee/peg-solitaire.c`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_native_c.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
