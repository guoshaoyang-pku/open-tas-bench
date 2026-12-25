# Upstream: code-yeongyu/wobble-rush-3d

- **Repository**: https://github.com/code-yeongyu/wobble-rush-3d
- **Pinned commit**: `b395e4a91ebd`
- **Core physics source**: `src/shared/` (pure DOM-free TypeScript, fixed 60 Hz step, deterministic obstacle kinematics, zero `Math.random` / `Date.now`)
- **Course**: `sunrise-scramble` (`SUNRISE_SCRAMBLE`, 22 platforms, 15 obstacles, 6 checkpoints)
- **Bundling**: `build_core.mjs` bundles `src/shared/` via local `esbuild` into `core/wobble_rush_3d.mjs` (Node v22 ESM, zero `bun` required, zero physics modifications).
