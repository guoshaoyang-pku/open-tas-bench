# Upstream Provenance — `jonathanperis/speedy-bird-lynx`

- **Repository**: https://github.com/jonathanperis/speedy-bird-lynx
- **License**: MIT
- **Pinned Commit**: `f384de770522`
- **Language / Engine**: TypeScript (pure headless simulation core, 60 Hz fixed timestep)
- **Compiled Modules** (unmodified, compiled via `tsc --ignoreConfig`):
  - `src/constants.ts`
  - `src/types.ts`
  - `src/game/engine.ts`
- **Core Tests**: 28/28 passing (`tests/engine.test.ts`: 18, `tests/preferences.test.ts`: 10)
- **Determinism Notes**: Zero DOM/canvas, zero `Math.random`, zero wall-clock calls inside `src/game/engine.ts`. Seeded `xorshift32` PRNG with Murmur3 finalizer (`mixSeed`) stored inside `GameSnapshot.randomState`. Speed scales monotonically at `+1%` per point (`SPEED_PER_POINT = 0.01`).
- **Physics Alterations**: None. Upstream physics constants and collision math (`collidesWithPipe`) are unmodified.
