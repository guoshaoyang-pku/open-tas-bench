# ext_js_harmless — Upstream Provenance

- **Upstream Repository**: https://github.com/atomic14/harmless
- **License**: MIT (`LICENSE`)
- **Commit SHA**: `7224e2b825f9bddf286438d9f57393b793f29798` (`7224e2b825f9`)
- **Genre**: 3D space flight/combat simulation (Elite 1984 tribute)
- **Runtime**: Node.js v22.24.0 (`--experimental-strip-types`, zero DOM/WebGL, zero GPU)
- **Simulation Core**: Imports upstream modules directly (`src/player.ts`, `src/game/npc.ts`, `src/game/ordnance.ts`, `src/game/fire-resolution.ts`, `src/game/collisions.ts`, `src/game/gunnery.ts`, `src/game/systems.ts`, `src/game/rng.ts`) at `FIXED_DT = 1/60` (60 Hz) with zero modifications to upstream game physics.
- **Action Space**: Compact discrete keyboard-analogue tokens per 60 Hz tick: `.` (neutral) or subset of `L`/`R` (roll), `U`/`D` (pitch), `+`/`-` (throttle), `F` (fire laser), `E` (E.C.M.).
