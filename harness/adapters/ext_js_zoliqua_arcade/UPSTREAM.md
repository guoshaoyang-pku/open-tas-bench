# ZoliQua/Arcade-Game-Center Adapter (`ext_js_zoliqua_arcade`)

- **Upstream Repo**: `https://github.com/ZoliQua/Arcade-Game-Center`
- **Commit**: `a5d01e45`
- **License**: MIT
- **Included Games (3 decoupled pure-logic engines)**:
  - `breakout` (`apps/breakout/src/logic/`): 120 Hz fixed-step physics, seeded uint32 RNG (`seed42`, `seed99`). Target: clear 3 levels with 0 deaths.
  - `tetris` (`apps/tetris/src/logic/`): SRS Guideline rotation + 7-bag RNG via deterministic `mulberry32(seed)` (`seed42`, `seed99`). Target: 40-line sprint with high score / Tetrises.
  - `pacman` (`apps/pacman/src/logic/`): Pure deterministic maze simulation (`TICK_MS = 150`). Upstream has zero RNG state (`rng_used: false`). Target: clear Level 1 with 0 deaths.
- **Strictly Excluded**:
  - `apps/snake` (explicitly excluded per task curation policy).
  - `apps/invaders` (already covered by `ext_js_zoliqua_invaders`).
- **Rule Integrity**: Core logic modules are bundled verbatim via `esbuild` from upstream TypeScript source with zero rule modifications.
