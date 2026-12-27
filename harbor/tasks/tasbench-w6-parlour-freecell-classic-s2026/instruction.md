# FreeCell (Parlour): freecell_classic_s2026 (seed 2026)

Maximize `Foundation Cards` on FreeCell (Parlour) level `freecell_classic_s2026` (seed 2026) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w6-parlour-freecell-classic-s2026` | `ext_ts_parlour` / `freecell_classic_s2026` (seed `2026`, `60 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_ts_parlour/` via `harbor/runtime/js_replay_wave6.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `Foundation Cards` (higher is better); `solved == true` required (else reward `0.0`)
- **Baseline / Target**: `4.0` (`baseline_greedy_v1`) -> `52` (`99` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_ts_parlour","level_id":"freecell_classic_s2026","rng_seed":2026,"actions":[...]}
```
- **Actions**: FreeCell move strings (`t2f:c<N>`, `c2f:<N>`, `t2c:c<N>-><M>`, `c2t:<N>->c<M>`, `t2t:c<N>[<card>]->c<M>`, etc.).

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave6.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
