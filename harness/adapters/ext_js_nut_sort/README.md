# ext_js_nut_sort

Adapter for **ZoliQua/Nut-Sort-Game** (MIT, commit `38ca065acb76871b845e863bbace7a51dbdec50f`, TypeScript, zero `Math.random`).

## Upstream Details
- **Repository:** `ZoliQua/Nut-Sort-Game`
- **Commit:** `38ca065a` (`38ca065acb76871b845e863bbace7a51dbdec50f`)
- **License:** MIT
- **Engine modules loaded directly via `ts_loader.mjs` (Node v22 `stripTypeScriptTypes`):**
  - `src/logic/constants.ts`, `src/logic/rules.ts`, `src/logic/scoring.ts`
  - `src/logic/levels.ts` (imports `src/logic/levels.json`), `src/logic/solver.ts`, `src/logic/game.ts`
- **Determinism:** 0 `Math.random` calls across `src/`; `rng_seed = 0`, `rng_used = false`.

## Action & Scoring
- **Action format:** `"from->to"` (move top nut of bolt `from` onto bolt `to`).
- **Metric:** Upstream `levelScore = round(100 * types * min(1, par / moves))` (higher is better; `0` when unsolved).
- **Curated levels (8 of 20, spanning all 7 bands):** `level_01`, `level_02`, `level_04`, `level_07`, `level_10`, `level_13`, `level_16`, `level_20`.

## Agents
- `baseline_greedy_heuristic`: 1-step deterministic greedy heuristic with canonical visited-state deduplication (no backtracking).
- `tas_astar_optimal_par`: Upstream exact shortest-path A* solver (`solve(layout, { prune: true })`) with admissible lower-bound heuristic and canonical bolt-order-independent keys; matches proven upstream `par` on all 8 curated levels.

## Usage
```bash
node cli.mjs --repo-path /path/to/Nut-Sort-Game --mode all --out-dir /path/to/runs
node cli.mjs --repo-path /path/to/Nut-Sort-Game --mode verify --verify-files /path/to/runs/ext_js_nut_sort_*.json
```
