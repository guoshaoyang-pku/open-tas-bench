# cykod/quintus2 Adapter (`ext_js_quintus2`)

- **Upstream Repo**: `https://github.com/cykod/quintus2`
- **Commit**: `0334c785e0feaad4dc8af48e49adeb1cbdaf68b0` (`0334c785`)
- **License**: MIT
- **Engine**: `@quintus/headless` + seeded RNG + fixed 60 Hz step + `InputPlugin` replay
- **Included Games (3 decoupled example games)**:
  - `artillery` (`examples/artillery/`): Destructible terrain, wind, ballistic cannon aiming/charging, 6 crate targets, 10 shells, 2x direct-hit bonus, +50 unused shell bonus (1,400 max score). Zero external assets required.
  - `breakout` (`examples/breakout/`): 3 levels (`level1`–`level3`), paddle-angle reflection physics, `wide`/`multi`/`speed` power-ups, 3 lives. Uses bundled XML atlas definitions only (no PNGs in headless mode).
  - `space-shooter` (`examples/space-shooter/`): 60s fixed-horizon (3,600 frames) escalating waves with boss every 3rd wave, `shield`/`rapid`/`spread` power-ups, 3 lives. Uses bundled `tileset.xml` only.
- **Strictly Excluded**: Snake (none present / never included).
- **Rule Integrity**: All 3 games are bundled verbatim from unmodified upstream TypeScript/TSX source via `esbuild` (`build.mjs`) and driven through `@quintus/headless`.
