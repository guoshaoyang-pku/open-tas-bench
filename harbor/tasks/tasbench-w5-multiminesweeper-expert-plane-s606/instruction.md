# Multi-Topology Minesweeper: expert_plane_s606 (seed 606)

Maximize `safe_cells_opened (higher_is_better)` on Multi-Topology Minesweeper level `expert_plane_s606_tas` (seed 606) via deterministic replay.

## Spec
- **Task / Game**: `tasbench-w5-multiminesweeper-expert-plane-s606` | `ext_js_multiminesweeper` / `expert_plane_s606_tas` (seed `606`, `1 Hz`)
- **Kernel**: `/opt/tasbench/harness/adapters/ext_js_multiminesweeper/` via `harbor/runtime/js_replay_wave5.mjs` (shared in `tasbench-base:latest`; read-only)
- **Metric**: `safe_cells_opened (higher_is_better)` (higher is better); continuous score
- **Baseline / Target**: `130.0` (`baseline_single_cell`) -> `349` (`278` steps)

## Deliverable (`/app/solution.json`)
```json
{"schema_version":"1.0","game_id":"ext_js_multiminesweeper","level_id":"expert_plane_s606_tas","rng_seed":606,"actions":[...]}
```
- **Actions**: Cell reveal actions on planar/cylinder/torus topologies.

## Verification
- Double-run deterministic replay in an isolated verifier container; mismatches, illegal actions, or invalid JSON score `0.0`.
- Reward is linearly normalized into `[0.0, 1.0]` from `baseline_score` to `reference_score`.
- Local check: `python3 -B /opt/tasbench/harbor/runtime/verify_wave5.py --task /app/task.json --solution /app/solution.json --log-dir /logs/verifier`
