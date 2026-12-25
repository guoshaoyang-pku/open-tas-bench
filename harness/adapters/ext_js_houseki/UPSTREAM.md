# Upstream Metadata: `ext_js_houseki`

- **Repository**: `https://github.com/johnmorrisdotca/houseki`
- **Package**: `@johnmorrisdotca/houseki` (`0.6.1`)
- **Commit SHA**: `d87297ad920b0a4297a54c9b2ca3cede141d7c43`
- **License**: MIT (`LICENSE` present in upstream repo)
- **Language / Runtime**: TypeScript compiled to ES2022 ESM (`tsc -p tsconfig.json`), zero runtime dependencies, Node.js `v22.24.0`
- **Adapted Engines (3 of 5 deterministic engines)**:
  - `gemSwap` (`dist/gem-swap.js`) — match-3 swap puzzle with seals, colour collection, score goals, and cascades
  - `stoneCollapse` (`dist/stone-collapse.js`) — cluster-collapse (SameGame-style) puzzle with move limits and clear-all goals
  - `magneticBlocks` (`dist/magnetic-blocks.js`) — falling block puzzle with magnetic polarity floors (`calm`/`magnetic`), chains, and target clears
- **Determinism Audit**:
  - `Math.random`: 0 hits in `src/gem-swap`, `src/stone-collapse`, `src/magnetic-blocks`, `src/nature`
  - `Date.now`: 0 hits in those engines (`new Date` used only for ISO `dailyDate` validation)
  - 12/12 runs double-run verified (`determinism_hash`, `actions_sha256`, `state_sha256`)
- **Vendored Scope**: Compiled `.js` only for `gem-swap`, `stone-collapse`, `magnetic-blocks`, and `nature` under `engine/` (`.d.ts` stripped).
