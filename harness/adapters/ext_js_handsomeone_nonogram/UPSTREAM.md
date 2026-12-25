# HandsomeOne/Nonogram Adapter (`ext_js_handsomeone_nonogram`)

- **Repository**: https://github.com/HandsomeOne/Nonogram
- **Version**: `0.8.0` (`package.json`)
- **Commit SHA**: `8940df6f986665da7a8ac77f453b03aee30c6171`
- **License**: MIT (`LICENSE.md`)
- **Language / Engine**: TypeScript (`src/worker.ts` line-constraint propagation solver, zero runtime dependencies)
- **Upstream Smoke (Batch 48)**: `PASS_WITH_SHIM` (`Mr=4`, `Dn=4`; Node `--experimental-strip-types` failed on legacy TS angle-bracket casts `<T>expr` and `worker!./worker.ts` Rollup import)

## Headless Shim (`upstream_worker_shim.mjs`)

Extracts upstream `src/worker.ts` into a synchronous ES module with zero rule/logic changes:
- Stripped legacy TypeScript type annotations and angle-bracket casts (`<number>`, `<status>`)
- Removed WebWorker `/// <reference>` directives and `onmessage` global
- Captured `postMessage()` payloads into a synchronous return object (`{ type, grid, hints, scanner, scanSteps, cellsUpdated }`)
- Exported upstream `WorkerStatus`, `calculateHintsFromGrid`, `isLineCorrectInGrid`, and `eekwall` for independent replay verification

Every action is a canonical axis-aligned contiguous fill stroke:
- `H:<y>:<x0>-<x1>`: horizontal stroke across row `y` from `x0` to `x1` inclusive
- `V:<x>:<y0>-<y1>`: vertical stroke across column `x` from `y0` to `y1` inclusive

Each replay starts from an empty grid, applies strokes sequentially, and verifies every row and column via upstream `isLineCorrectInGrid()`.

## Curated Benchmark (8 Diverse Puzzles, 2×4 to 21×21)

Includes 4 exact upstream demo/benchmark puzzles from `docs/index.html` and `test/benchmark.html` plus 4 curated puzzles spanning rectangular grids and switching-component backtracking cases:
1. `2x4-upstream_play2_2x4_stripes` — upstream `play2` / `solve1` (trivial)
2. `2x4-upstream_play1_2x4_checker` — upstream `play1` (ambiguous, requires backtracking)
3. `5x5-classic_5x5_plus` — classic 5×5 plus sign (easy)
4. `5x7-rect_5x7_arrow` — rectangular 5×7 right arrow (easy_rect)
5. `6x6-branch_6x6_ambiguous` — 6×6 switching-component grid (hard_branch, requires backtracking)
6. `10x10-classic_10x10_heart` — classic 10×10 heart (medium)
7. `20x20-upstream_adv_solve2_20x20` — exact upstream `docs/index.html` `adv-solve2` (hard_large)
8. `21x21-upstream_benchmark_21x21` — exact upstream `test/benchmark.html` / `docs/index.html` `solve2` (expert_large)

- **Metric**: `Strokes (zero-mistake, lower is better)` (`higher_is_better: false`)
- **Seed**: `42` (deterministic clue-only solve; zero solution peeking)

## Agents

- `baseline_line_prop`: executes upstream `runUpstreamWorkerSolver()` (`src/worker.ts` line-constraint propagation) and emits maximal horizontal contiguous fill runs (`H:<y>:<x0>-<x1>`). Honest losses are preserved when upstream line propagation stalls with `UNSET` cells (`solved: false`, `extra.solved: false`).
- `tas_backtrack_konig_v1`: runs fast DP line-constraint propagation + deterministic MRV backtracking purely from row/column hints, then constructs the bipartite intersection graph of maximal horizontal runs $\mathcal{R}$ and vertical runs $\mathcal{C}$ and computes the **exact minimum vertex cover** via Kuhn's maximum bipartite matching + Kőnig's theorem (`|MVC| = |MaxMatching|`).

## Verification

All 16 runs (`8 puzzles × 2 agents`, seed `42`) were executed on `pro5kvrdma2` (`nice -n 10`, zero GPU, Node `v22.24.0`, `/dev/shm/handsomeone_nonogram_work`, cleaned up afterward) and passed:
- Double-run determinism (`determinism_hash`, `actions_sha256`, `state_sha256` identical across two independent runs)
- Independent replay verification via upstream `isLineCorrectInGrid` (`baseline_line_prop`: **6/8 solved**, honest losses on both backtracking puzzles; `tas_backtrack_konig_v1`: **8/8 solved**, strictly fewer strokes on all 6 baseline-solved puzzles)
- Kőnig minimum vertex cover optimality certificate on all 8 puzzles
