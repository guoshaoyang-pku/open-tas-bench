# pcowhill/claude-nanogram Adapter (`ext_js_claude_nanogram`)

- **Repository**: https://github.com/pcowhill/claude-nanogram
- **Title**: Nonogram Odyssey
- **Commit SHA**: `74e7b7d2a822cabfdd8d1ddc65a057ae3e27b09f` (`Merge pull request #2 from pcowhill/claude/nonogram-feedback-fixes-jlni1l`)
- **Version**: `1.0.0`
- **License**: MIT (`package.json`)
- **Language / Engine**: TypeScript (pure headless `src/core/` and `src/game/board.ts`, zero DOM/React/runtime dependencies)
- **Upstream Smoke (Batch 47)**: `PASS_CORE` — 192 tests passed

## Zero Rule Changes & Native Node Execution

Upstream `src/core/*.ts`, `src/game/board.ts`, and `src/persistence/schema.ts` are unmodified. All relative imports already carry `.ts` extensions, so Node.js `v22.24.0` executes the upstream TypeScript modules directly with zero transpilation.

Every action is a canonical axis-aligned contiguous fill stroke:
- `H:<y>:<x0>-<x1>`: horizontal drag stroke across row `y` from `x0` to `x1` inclusive
- `V:<x>:<y0>-<y1>`: vertical drag stroke across column `x` from `y0` to `y1` inclusive

Each stroke is replayed through upstream `applyStroke()` in Classic mode and simultaneously checked cell-by-cell with `attemptThreeLifeMove()` in Three-Life mode to prove **0 mistakes and 3/3 lives remaining**. Completion is checked with `isSolved()`, `evaluateSubmission()`, and `checkProgress()`.

## Curated Benchmark (8 Diverse Puzzles, All 7 Tiers)

- Sizes span **6×5** (smallest in catalog) to **30×30** (largest in catalog), including square and rectangular (tall & wide) grids.
- All 7 difficulty tiers represented: Gentle (`L7`), Easy (`L250`), Moderate (`L350`), Challenging (`L450`), Hard (`L650`), Expert (`L820`), and Master (`L989`, `L1000`).
- **Metric**: `Strokes (zero-mistake, lower is better)` (`higher_is_better: false`).
- **Seed**: `42` (deterministic clue-only solve; zero solution peeking).

## Agents

- `baseline_row_sweep`: runs upstream `solveLogically(clues, width, height, { maxTier: 5 })` purely from clues, then emits all maximal horizontal contiguous runs (`H:<y>:<x0>-<x1>`).
- `tas_konig_min_stroke_v1`: runs upstream `solveLogically` purely from clues, constructs the bipartite intersection graph $G = (\mathcal{R}, \mathcal{C}, E)$ of maximal horizontal runs $\mathcal{R}$ and maximal vertical runs $\mathcal{C}$ (each filled cell is an edge), solves exact maximum bipartite matching via Kuhn's augmenting paths, and extracts the **exact minimum vertex cover** via alternating BFS (**Kőnig's theorem**: $|\text{MVC}(G)| = |\text{MaxMatching}(G)|$). Asserts the optimality certificate (`cover_size === matching_size`) and full cell coverage before emitting strokes.

## Verification

All 16 runs (`8 puzzles × 2 agents`, seed `42`) were executed on `pro5kvrdma2` (`nice -n 10`, zero GPU, Node `v22.24.0`, `/dev/shm/claude_nanogram_work`, cleaned up afterward) and passed:
- Double-run determinism (`determinism_hash`, `actions_sha256`, `state_sha256` identical across two independent runs)
- Independent action-replay verification (`replay_verified: true`, `solved: true`, `mistakes: 0`, `lives_left: 3`)
- Kőnig minimum vertex cover optimality certificate on all 8 puzzles
