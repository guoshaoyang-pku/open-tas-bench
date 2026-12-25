# Upstream: `hellojanpacan/hayao-js`

- **Repository**: https://github.com/hellojanpacan/hayao-js
- **Commit**: `2522b8bc`
- **License**: MIT
- **Architecture**: Headless-native deterministic 2D game/simulation engine (bans `Math.random`/`Date.now` engine-wide; seeded `Rng`, fixed-step simulation, built-in puzzle `solve()` harness).
- **Selected decoupled scenarios** (no Snake present):
  1. `small_flame` — 60 Hz continuous jetpack physics & fuel-economy climb (`examples/small-flame/logic.ts` + `bot.ts`, deterministic chamber `nightshaft`, `rng_used: false`).
  2. `lumen` — Seeded procedural chain-fire prism-beam puzzle (`examples/lumen/logic.ts` + `generate.ts`, `ratingBand=1800`, 6×6 exact-3-spark boards, `rng_used: true`).
  3. `sokoban` — Classic box-pushing puzzle across 3 handcrafted levels chained sequentially (`examples/sokoban/logic.ts`, `rng_used: false`).
- **Bundle**: `core/hayao_bundle.mjs` built unmodified via `esbuild` from upstream TypeScript modules + `@hayao` (`src/index.ts`). Zero physics or game-rule modifications.
