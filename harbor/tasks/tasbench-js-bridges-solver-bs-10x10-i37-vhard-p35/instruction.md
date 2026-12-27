# JS Bridges Solver (Hashi): bs_10x10_i37_vhard_p35

Connect all islands with valid non-crossing bridges in minimal edits (lower is better). Level: `bs_10x10_i37_vhard_p35` (seed 1035).

## Spec
- **Task / Game**: `tasbench-js-bridges-solver-bs-10x10-i37-vhard-p35` | `ext_js_bridges_solver` / `bs_10x10_i37_vhard_p35` (seed `1035`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_bridges_solver/` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Penalty-adjusted bridge edges (edges + 10000 if unsolved, lower is better)` (lower is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `10005` (`baseline_single_pass_forced_v1`) -> `36` (`36` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_bridges_solver","level_id":"bs_10x10_i37_vhard_p35","rng_seed":1035,"actions":[...]}
```
- **Actions**: List of bridge dicts `{"r1": int, "c1": int, "r2": int, "c2": int, "count": 0..2}`.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 /opt/tasbench/harbor/runtime/verify.py --task /app/task.json --solution /app/solution.json --log-dir /tmp/verify`
