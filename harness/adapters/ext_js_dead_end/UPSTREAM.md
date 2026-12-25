# Upstream Metadata: `ext_js_dead_end`

- **Repository**: `https://github.com/arfeo/DeadEnd`
- **Commit SHA**: `bfb53a0d294fda94f32f255a8978122cfcbd11d1`
- **License**: MIT (`LICENSE` copied verbatim from upstream repo)
- **Language / Runtime**: TypeScript (extracted to pure zero-dependency ES2022 `.mjs`), Node.js `v22.24.0`
- **Genre**: DeadEnd II remake — Sokoban-like directional arrow-stone puzzle with kickback windup requirement (41 handcrafted levels)
- **Mechanics Faithfulness**:
  - `engine/dead_end_engine.mjs` faithfully extracts the exact state transition rules from `src/components/Game/render.ts` and `src/components/Game/animations.ts`:
    - Empty (`0`) or Exit (`2`) cell ahead: ball moves one cell; stepping onto Exit solves the level.
    - Wall (`3`) or Stone (`4–8`) ahead: kickback cell behind ball (`ball - dir`) must be empty (`0`), otherwise move is rejected.
    - Stone push: only regular (`4`) or matching directional arrow stone (`5=up`, `6=right`, `7=down`, `8=left`) can be pushed, only if the cell behind the stone is empty (`0`) and not the Exit (`2`).
- **Determinism Audit**:
  - `Math.random`: 0 hits across entire upstream repo
  - `Date.now` / `performance.now`: 0 hits across entire upstream repo
  - Double-run verified (`determinism_hash`, `actions_sha256`, `state_sha256`) for all 16 curated runs (8 baseline + 8 exact A* TAS).
- **Vendored Scope**:
  - `engine/constants.mjs` — extracted `GridDimensions`, `MapObjects`, `Directions`
  - `engine/levels.mjs` — all 41 handcrafted levels verbatim from `src/constants/levels.ts`
  - `engine/dead_end_engine.mjs` — pure headless transition shim (zero DOM/canvas deps)
