# Upstream Provenance — `ext_js_gta7`

- **Repository**: `https://github.com/depixeled-chris/gta7`
- **License**: MIT
- **Commit**: `bd5ee61a`
- **Upstream test suite**: 17/17 test files, 164/164 tests passed (`vitest run --run` on `pro5kvrdma2`)
- **Decoupled modules bundled unmodified into `core.mjs` via `esbuild`**:
  - `src/vehicles/VehicleModel.ts` (`stepVehicle`, `speedOf`, `lateralSpeedOf`, `crashDamage`, `CAR_MAX_HEALTH`)
  - `src/vehicles/profiles.ts` (`PROFILES`, `PLAYER_PROFILE`, `INTERCEPTOR`)
  - `src/world/City.ts` (`generateCity`, `DEFAULT_CITY`)
  - `src/systems/Collision.ts` (`circleOverlap`, `resolveCarImpulse`, `segmentBlocked`)
  - `src/systems/SpatialGrid.ts` (`SpatialGrid.resolve`)
  - `src/core/rng.ts` (`createRng`, `hashSeed`)
  - `src/core/math.ts` (`clamp`, `damp`, `leadTime`, `pursuitSpeed`)
- **Physics integrity**: Zero alterations to upstream vehicle physics, crash damage, city geometry, collision math, or PRNG.
