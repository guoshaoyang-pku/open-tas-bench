# Upstream Source: `pwmarcz/kaboom`

- **Repository:** `https://github.com/pwmarcz/kaboom`
- **Commit:** `2c5cc170ae7a2ac6faf4da348e13b50c5c3dddb4` (`2c5cc170ae7a`)
- **License:** MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Batch 63 status:** `PASS_WITH_SHIM`
- **Copied upstream source files (verbatim, unmodified):**
  - `lib/minisat.js` (Emscripten-compiled MiniSAT solver used by Kaboom)
  - `sat.js` (CNF cardinality encoder and `Sat` wrapper)
  - `index.js` (`Game`, `LabelMap`, `Shape`, `Solver`, `makeSolver`)

## Adapter Design

- **Adapter ID:** `ext_js_kaboom_pwmarcz`
- **DOM-decoupling shim:** Runs the verbatim upstream `lib/minisat.js`, `sat.js`, and `index.js` inside a Node.js `vm` context with minimal no-op `document`/`window` stubs, a deterministic mock `Date`, and a seeded Mulberry32 PRNG replacing `Math.random`.
- **Policies compared (8 boards × 2 policies = 16 verified replays):**
  - `baseline_single_cell`: Basic local single-cell Minesweeper deduction (flag all unknowns when count equals label; reveal remaining unknowns when flag count equals label), with deterministic row-major fallback when stuck.
  - `tas_upstream_sat`: Uses Kaboom's upstream MiniSAT `Solver` hints (`Hint.SAFE` on boundary and `outsideIsSafe()` outside boundary), with deterministic non-deadly fallback only when forced to guess.
- **Scoring:** `higher_is_better: true`; `final_score` = safe cells revealed before win or mine hit. Honest outcomes (`solved: true` only when `game.state === 'WIN'`).
- **Determinism:** Seeded Mulberry32 PRNG per scenario/policy. Double-run verified on `determinism_hash`, `actions_sha256`, and `state_sha256`.
