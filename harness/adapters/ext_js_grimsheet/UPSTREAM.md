# ext_js_grimsheet

- **Upstream Repository**: https://github.com/UBayouski/Grimsheet
- **Commit SHA**: `dd81217eade50c451d3276232257aa1d0830c8ca` (Batch 40 #2)
- **License**: MIT
- **Simulation**: Pure deterministic TypeScript spreadsheet roguelike dungeon puzzle bundled directly from unmodified upstream source (`src/engine/`, `src/model/`, `src/game/`, `src/levels/`, `src/play/headless.ts`) into zero-dependency ESM (`core.mjs`) via `rolldown v1.2.16` on `pro5kvrdma2` (Node v22.24.0).
- **Entrypoint**: `startRun({ ...levelById(id), seed })` and `applyAction(state, action)` with discrete turn actions (`move` N/S/E/W, `wait`, `edit`, `undo`).
- **Level / Objective**: `dungeon_all_6` — Clear all 6 levels (`01-the-corridor` through `06-the-audit`) sequentially with maximum score, minimal turns, and minimal damage.
- **Scoring Formula**: `clears * 1000 + hp_remaining * 50 + ink_remaining * 30 - turns * 5 - damage * 20` (`higher_is_better: true`).
- **Policies**:
  - `baseline_greedy`: BFS shortest-path movement only (zero cell edits). Clears 1/6 levels (score 1,010, 32 turns, 21 damage).
  - `tas_beam`: Spreadsheet-aware beam search (`beamWidth=120`, `maxTurns=30`) with generic formula-derived edit candidate synthesis (zeroing numeric rules, breaking circular haunts, fixing `/0` divisors, factoring multiplicative equality targets like `1337 = 7 * 191`, and zeroing `SUM` ranges via additive negation `-1`). Clears 6/6 levels (score 6,990, 68 turns, 0 damage, 26/26 HP remaining, 1 ink remaining) across seeds 42 and 99.
- **Verification**: Double-run verified (`verified_double_run: true`) on `pro5kvrdma2` with matching `determinism_hash` and `actions_sha256` across both seeds.
