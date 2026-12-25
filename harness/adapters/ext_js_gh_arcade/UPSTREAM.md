# Upstream Provenance: `ext_js_gh_arcade`

- **Repository**: `https://github.com/TMHSDigital/GH-Arcade`
- **Batch**: Batch 34 (`/tmp/open-tas-ext-batch34/TMHSDigital__GH-Arcade`)
- **License**: MIT
- **Selected Games (3 decoupled pure-TS games; Snake strictly excluded)**:
  1. `ext_js_gh_arcade_lander` (`games/lander/rules.ts`, `games/lander/config.ts`) — Stage 3 with wind (`stage3_wind`)
  2. `ext_js_gh_arcade_glide` (`games/glide/rules.ts`, `games/glide/cave.ts`, `games/glide/config.ts`) — 1500m cave run with spikes, blocks, moving gates, and orb streak multipliers up to x8 (`run_1500m_all_hazards`)
  3. `ext_js_gh_arcade_astro` (`games/astro/rules.ts`, `games/astro/config.ts`) — 3-wave wraparound shooter with rock splitting and wave-3 saucer (`waves_3_0death`)
- **Excluded**: `games/snake` (explicitly excluded per task curation).
- **Build**: Unmodified upstream TypeScript modules bundled with `rolldown v1.3.4` into `dist/engine_bundle.mjs` (35.60 kB ESM, zero external dependencies). Zero modifications to game rules or physics.
- **Determinism**: Uses `mulberry32(seed)` matching upstream `shared/rng.ts` and fixed 60 Hz (`dt = 1/60`) ticks. Every run is double-run verified (`verified_double_run: true`, matching `determinism_hash` and `actions_sha256`).
