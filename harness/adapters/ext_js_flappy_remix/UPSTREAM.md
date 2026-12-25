# Upstream Provenance — `Horsti95/Flappy-Remix`

- **Repository**: https://github.com/Horsti95/Flappy-Remix
- **License**: MIT
- **Pinned Commit**: `4df97bd27f322a596cf70ce6e1d2561ed233729d` (`4df97bd27f32`)
- **Language / Engine**: TypeScript (pure headless simulation core, 60 Hz fixed timestep)
- **Bundled Modules** (unmodified):
  - `src/game/config.ts` (`DEFAULT_CONFIG`, `SimConfig`)
  - `src/game/rng.ts` (`Rng`, `hashStringToSeed`)
  - `src/game/sim.ts` (`Sim`, `InputEvent`, `Pipe`, `SimSnapshot`)
  - `src/game/replay.ts` (`replayRun`, `validateInputCadence`, `ReplayResult`)
- **Bundler**: `esbuild` (ESM, `--platform=node --target=node22`) -> `core_bundle.mjs`
- **Determinism Notes**: Zero DOM/canvas, zero `Math.random`, zero wall-clock calls inside `src/game/{config,rng,sim,replay}.ts`. Seeded mulberry32 PRNG (`Rng`). Difficulty ramps monotonically with score (`speedScale = 1.04`, `gapShrinkPerStep = 4`, `difficultyStep = 20`, capped at `maxDifficultyLevel = 20`).
- **Physics Alterations**: None. Upstream physics constants and collision math (`circleRect`) are unmodified.
