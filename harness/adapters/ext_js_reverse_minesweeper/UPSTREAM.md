# Upstream Provenance: `ext_js_reverse_minesweeper`

- **Repository**: `https://github.com/pisan-labs/reverse-minesweeper-studio`
- **Version**: `1.0.0`
- **Commit**: `fba71059199d4dd4d9877f164747ebe0724645cb`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Yusuf Pisan)
- **Batch**: Batch 45 #9 (`PASS_CORE`, 41/41 core vitest tests passed, `tsc --noEmit` RC=0; `test/theme.test.ts` expects sibling `../platform/src/theme/hw-theme.js` outside core)
- **Engine used (unmodified headless TS)**: `src/core/board.ts`, `src/core/game.ts`, `src/core/presets.ts`, `src/core/solver.ts`, `src/core/suggest.ts` (loaded directly via Node.js v22.24.0 `--experimental-transform-types` with a `node:module` `registerHooks` resolver for extensionless `.ts` imports — zero `npm install`, zero bundler, zero modifications to upstream files).
- **Determinism note**: Zero `Math.random`, zero `Date.now`, zero `performance.now`, and zero DOM calls in `src/core/*`. Random boards use upstream's deterministic `mulberry32(seed)` PRNG.

## Usage (on `pro5kvrdma2`)

```bash
nice -n 10 /tmp/open-tas-bench-env/node-v22-linux-x64/bin/node \
  --experimental-transform-types \
  adapter.mjs \
  <upstreamRepoDir> \
  <runsDir> \
  <summaryPath>
```

## Curated Scenarios (8 Diverse Scenarios, 16 Verified Runs)

Covers all 5 upstream deduction tiers (`Tier 0` Opening, `Tier 1` Single-cell rules, `Tier 2` Pairwise overlap, `Tier 3` Frontier search, `Tier 4` Global mine count) plus the deliberately sealed/ambiguous `trap` preset.

| Scenario ID | Source | Dims | Mines | Safe Cells | Required Tier | Baseline Opened | Baseline Actions | TAS Opened | TAS Actions (opens/chords/flags) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `preset_arrow` | `preset:arrow` | 16x12 | 37 | 155 | T0 | 155/155 (100%, won) | 1 | 155/155 (100%, won) | 1 (1/0/0) |
| `preset_hi` | `preset:hi` | 16x12 | 32 | 160 | T1 | 160/160 (100%, won) | 46 | 160/160 (100%, won) | 38 (1/5/32) |
| `preset_heart` | `preset:heart` | 16x14 | 70 | 154 | T2 | 152/154 (98.7%, stuck) | 35 | 154/154 (100%, won) | 39 (3/0/36) |
| `preset_idil` | `preset:idil` | 20x13 | 41 | 219 | T2 | 217/219 (99.09%, stuck) | 76 | 219/219 (100%, won) | 62 (7/15/40) |
| `rand_12x12_s1073` | `randomBoard(12,12,0.19,1073)` | 12x12 | 28 | 116 | T3 | 25/116 (21.55%, stuck) | 9 | 116/116 (100%, won) | 66 (18/20/28) |
| `preset_box` | `preset:box` | 14x12 | 26 | 142 | T4 | 112/142 (78.87%, stuck) | 27 | 142/142 (100%, won) | 35 (9/0/26) |
| `rand_12x12_s505` | `randomBoard(12,12,0.16,505)` | 12x12 | 21 | 123 | T4 | 46/123 (37.4%, stuck) | 14 | 123/123 (100%, won) | 44 (12/11/21) |
| `preset_trap` | `preset:trap` | 14x12 | 27 | 141 | Sealed (unsolvable) | 112/141 (79.43%, stuck) | 27 | 112/141 (79.43%, stuck) | 27 (1/0/26) |

## Policy Comparison (`higher_is_better: true`, metric: `safe_cells_opened`)

- **`baseline_tier1_single_cell`**: Zero-guess player applying only Tier 1 single-cell rules (no pairwise overlap, no frontier enumeration, no global mine count, no chording). Solves **2/8** scenarios.
- **`tas_exact_tiered_chord_solver`**: Exact zero-guess tiered logic deduction from unmodified upstream `solve(board, { searchLimit: 250000 })` (Tiers 0–4) executed through unmodified `game.ts` with greedy chord optimization (`openCell` on already-open satisfied numbers covering >= 2 safe hidden neighbors). Solves **7/8** scenarios (100% of guess-free boards; stops honestly on sealed `preset_trap`).

## Verification

- Every run executes twice from scratch verifying identical `determinism_hash`, `actions_sha256`, `state_sha256`, `status`, and `safe_cells_opened`.
- Every replay is independently replayed through unmodified upstream `newGame` / `openCell` / `toggleFlag` with 0 mines exploded.
- All 16 replay files pass `python3 scripts/validate_submission.py`.
