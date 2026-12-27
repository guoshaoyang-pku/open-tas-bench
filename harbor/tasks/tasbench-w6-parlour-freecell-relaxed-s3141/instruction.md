# FreeCell (Parlour): freecell_relaxed_s3141 (seed 3141)

Maximize `Foundation Cards` on FreeCell (Parlour) level `freecell_relaxed_s3141` (seed 3141) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-parlour-freecell-relaxed-s3141` | `ext_ts_parlour` / `freecell_relaxed_s3141` (seed `3141`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_parlour/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Foundation Cards` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `4.0` (`baseline_greedy_v1`) -> `52` (`103` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_parlour","level_id":"freecell_relaxed_s3141","rng_seed":3141,"actions":[...]}
```
- **Actions**: FreeCell move strings (`t2f:c<N>`, `c2f:<N>`, `t2c:c<N>-><M>`, `c2t:<N>->c<M>`, `t2t:c<N>[<card>]->c<M>`, etc.).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
