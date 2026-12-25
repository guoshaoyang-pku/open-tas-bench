# Upstream: craigoley/neon-drift

- **Repository**: https://github.com/craigoley/neon-drift
- **Commit SHA**: `ee932cbcdd71`
- **License**: MIT
- **Slug**: `ext_js_craigoley_neon_drift` (distinct from existing `pacphi/neon-drift`)
- **Sim Core**: Pure TypeScript `src/game/` (`GameState.ts`, `Input.ts`, `Road.ts`, `Traffic.ts`, `Powerups.ts`, `Scoring.ts`, `Vehicle.ts`, `Biome.ts`, `Milestones.ts`, `SlalomScore.ts`, `Bot.ts`) + `src/utils/` (`constants.ts`, `detmath.ts`, `math.ts`, `rng.ts`)
- **Math Version**: `SIM_MATH_VERSION = 1` (deterministic transcendentals `detSin`/`detExp`/`detPow`, zero `Math.random()`, zero clock calls)
- **Bundling**: Bundled unmodified into standalone `core.mjs` (89 KB ESM) using `rolldown v1.5.1`
- **Tick Rate**: 60 Hz (`TIMESTEP = 1/60`)
- **Action Encoding**: `L` (-1.0), `l` (-0.5), `N` (0.0), `r` (+0.5), `R` (+1.0), optional `+S` suffix for `deploySlowMo`
