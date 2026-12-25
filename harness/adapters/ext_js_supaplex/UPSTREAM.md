# ext_js_supaplex — Upstream Provenance

- **Repository**: `https://github.com/VictorZakharov/supaplex-deepseek-v4-f`
- **Commit**: `d8ddeb630ecc`
- **License**: MIT
- **Core compiled from**: `src/core/*.ts` and `src/levels/index.ts` (zero DOM/RNG/clock dependencies)
- **Simulation cadence**: `TICK_MS = 50` (`tick_rate_hz = 20`); Murphy moves every `MURPHY_STEP_TICKS = 2` ticks.
- **Action space**: `U`, `D`, `L`, `R`, `N` (wait/neutral). Note: the upstream core does not implement a snap action (only 4-way movement and waiting).
- **Build command** (run on `pro5kvrdma2` with Node v22):
  ```bash
  tsc --target ES2020 --module commonjs --moduleResolution node --lib ES2020 \
    --strict true --noUncheckedIndexedAccess true --exactOptionalPropertyTypes true \
    --esModuleInterop true --skipLibCheck true --rootDir src --outDir core \
    src/core/constants.ts src/core/direction.ts src/core/grid.ts src/core/types.ts \
    src/core/input/InputState.ts src/core/tiles/tiles.ts src/core/engine/events.ts \
    src/core/engine/GameEngine.ts src/core/game/GameSession.ts \
    src/core/level/LevelLoader.ts src/core/level/LevelRegistry.ts \
    src/core/level/LevelValidator.ts src/levels/index.ts
  ```
- **Diagnostic note**: Exhaustive state-space search over `level_05_snik_snak` (idx 4) expanded all 198 reachable states in 26 ms with 0 surviving paths because the two 8-directional pursuing Snik Snaks trap Murphy on that open grid. The 3 representative benchmark levels selected are `level_01_first_steps` (idx 0, TSP collection), `level_06_portals` (idx 5, portal shortcut), and `level_07_explosion` (idx 6, pulsing explosion timing).
