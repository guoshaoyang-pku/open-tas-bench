# `ext_js_rusheng_nonogram`

Open-TAS-Bench adapter for **rusheng-world/nonogram-online** (Batch 46 `PASS_CORE` candidate).

## Upstream Metadata

- **Repository**: `https://github.com/rusheng-world/nonogram-online`
- **Commit**: `0404430672` (`04044306721f8e96fc4a8d62674701e6bf923835`)
- **License**: MIT
- **Upstream Tests**: 19 files / 229 tests passed (`vitest run`)
- **Core Modules** (`core/`): Zero-dependency pure ESM transpiled from upstream `src/core/{types,rng,clues,solver,difficulty,generator}.ts` via Node.js v22 `stripTypeScriptTypes`.

## Determinism & Generation

- Uses upstream seeded `mulberry32` RNG with `UNLIMITED_TIME_BUDGET_MS` and `allowDowngrade: false` so every puzzle is mathematically deterministic and independent of wall-clock speed.
- All 8 curated puzzles span `5x5` easy, `10x10` medium, `15x15` hard, and `20x20` expert, with `matched: true` and `unique: true`.

## Action Space & Agents

- Actions are zero-mistake paint strokes on the Nonogram board:
  - `H <row> <c1> <c2>`: paint horizontal segment `[c1, c2]` on `row`
  - `V <col> <r1> <r2>`: paint vertical segment `[r1, r2]` on `col`
  - `F <row> <col>`: paint single cell
- Score metric: `10000 - strokes` when solved with `0` mistakes, exact solution match, and exact clue match (`higher_is_better: true`).
- **`baseline_row_runs`**: Solves strictly from row/column clues using upstream `solvePuzzle`, then emits all maximal horizontal runs.
- **`tas_konig_min_stroke`**: Solves strictly from row/column clues using upstream `solvePuzzle`, models maximal horizontal/vertical runs as a bipartite graph whose edges are filled cells, and computes an **exact minimum vertex cover via Kuhn's maximum bipartite matching + Kőnig's theorem** (`optimal_proven: true`).

## Reproducing

```bash
nice -n 10 node harness/adapters/ext_js_rusheng_nonogram/cli.mjs submissions/runs
python3 scripts/validate_submission.py
```
