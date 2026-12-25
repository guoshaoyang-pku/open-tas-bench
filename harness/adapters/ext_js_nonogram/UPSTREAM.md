# Upstream Provenance: `ext_js_nonogram`

- **Repository**: `https://github.com/ZoliQua/Nonogram-Game`
- **Version**: `1.0.4`
- **Commit**: `9019b8abb12b5a65c3bdd759d8516721ee5671f1`
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 45 #6 (`PASS_CORE`, 196/196 unit tests passed, `check:pictures` 0 failing)
- **Engine used (unmodified headless TS)**: `src/pictures/sets.ts`, `src/pictures/normal.ts`, `src/pictures/dental.ts`, `src/pictures/art.ts`, `src/logic/clues.ts`, `src/logic/lineSolver.ts`, `src/logic/play.ts`, `src/logic/scoring.ts` (loaded directly via Node.js v22.24.0 `--experimental-strip-types` with a `node:module` `registerHooks` resolver for extensionless `.ts` imports — zero `npm install`, zero bundler, zero modifications to upstream files).
- **Determinism note**: Zero `Math.random` calls across all 88 files; all 73 official pictures (37 normal + 36 dental across 10×10, 15×15, and 20×20) are uniquely solvable by line propagation alone (`lineSolve`).

## Usage (on `pro5kvrdma2`)

```bash
nice -n 10 /tmp/open-tas-bench-env/node-v22-linux-x64/bin/node \
  --experimental-strip-types \
  /dev/shm/nonogram_work/adapter.mjs \
  /dev/shm/nonogram_work/repo \
  /dev/shm/nonogram_work/runs \
  /dev/shm/nonogram_work/summary.json
```

## Curated Puzzles (8 Official Puzzles, 16 Verified Runs)

| Picture ID | Set | Size | Filled Cells | Prop Rounds | 1-Pass Resolved | Baseline Strokes | Row/Col Runs | TAS König Optimal | Reduction |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `mirror-small` | dental | 10×10 | 36 | 8 | 13.0% | 36 | 10 / 11 | **10** | 72.2% |
| `star` | normal | 10×10 | 52 | 5 | 32.0% | 52 | 13 / 14 | **12** | 76.9% |
| `anchor` | normal | 15×15 | 61 | 9 | 6.7% | 61 | 25 / 28 | **16** | 73.8% |
| `mirror` | dental | 15×15 | 82 | 5 | 16.0% | 82 | 17 / 20 | **17** | 79.3% |
| `flower` | normal | 15×15 | 98 | 5 | 22.7% | 98 | 34 / 45 | **33** | 66.3% |
| `dental-chair-big` | dental | 20×20 | 119 | 8 | 9.8% | 119 | 25 / 31 | **21** | 82.4% |
| `teapot` | normal | 20×20 | 238 | 9 | 62.3% | 238 | 27 / 30 | **23** | 90.3% |
| `tools` | dental | 20×20 | 134 | 7 | 30.3% | 134 | 52 / 39 | **32** | 76.1% |

## Policy Comparison (`higher_is_better: false`, metric: `stroke_count`)

- Both policies derive the unique solution strictly from clues via unmodified upstream `lineSolve(clues, size)` (verified identical to `solutionOf(pic)`), with `mistakeCheck: true`, `mistakes: 0`, `hints: 0`, `backtracks: 0`, and `solved: true`.
- **`baseline_row_major_single_cell`**: Executes one single-cell fill `stroke` per filled cell in row-major order (`stroke_count = filled_cells`).
- **`tas_exact_konig_min_stroke_cover`**: Models filled cells `(r, c)` as edges of a bipartite graph between maximal contiguous horizontal runs (`H`) and maximal contiguous vertical runs (`V`). By König's theorem, the minimum vertex cover `C = (H \ visH) ∪ (V ∩ visV)` has exact cardinality equal to the maximum matching `|M|`, giving the provably globally optimal number of orthogonal fill strokes. Horizontal strokes are emitted first, followed by vertical strokes rotated to start on an unfilled cell so upstream `strokeMarks()` never interprets a stroke as a clear.

## Verification

- Every run executes twice from scratch (`runOnce` × 2) verifying identical `determinism_hash`, `actions_sha256`, `state_sha256`, `solved`, and `stroke_count`.
- Every replay is independently executed twice through unmodified upstream `initPlay` / `playReducer` / `isSolvedMarks` with `mistakeCheck: true`.
- All 16 replay files pass `scripts/validate_submission.py`.
