# Upstream Metadata — `ext_js_pachinko`

- **Repository**: [`cschweda/metaincognita-pachinko`](https://github.com/cschweda/metaincognita-pachinko)
- **Commit SHA**: `6591807ff4d067f4a8bde82ad74629222f8ed08a` (`6591807ff4d0`)
- **License**: MIT (`LICENSE.upstream`, `Copyright (c) 2026 Metaincognita`)
- **Language**: TypeScript (adapted to zero-dependency ES modules for Node.js v22.24.0)
- **Batch 53 Smoke Status**: `PASS_WITH_SHIM`
- **Smoke Notes**: Clean separated `src/physics` (`BallPool.ts`, `PhysicsConfig.ts`, `PinField.ts`) and `src/board/PlayField.ts`; requires TS build and deterministic `Math.random`/`Date.now` shim.

## Headless Determinism Shim

Upstream depends on `phaser@3.90.0` solely for Matter.js (`phaser/src/physics/matter-js/lib/...`), rendering (`scene.add.graphics()`/`text()`), and `localStorage` persistence. To run headlessly with zero external `node_modules` and 100% cross-machine determinism:

1. `physics_shim.mjs` implements a deterministic sub-stepped 2D rigid-body physics shim matching the exact `scene.matter` API used by `PlayField`, `PinField`, `BallPool`, `StartChakker`, `PayoutGate`, `TulipGate`, and `SidePocket` (circle-circle pin/ball collisions, oriented circle-rectangle wall collisions, sensor `collisionstart` triggers, gravity, restitution, friction, air drag, and `applyForce`).
2. `Math.random` is replaced per episode with a seeded Mulberry32 PRNG (`seededRandom(seed)`).
3. `Date.now()` and `performance.now()` are replaced with the simulation's fixed 60 Hz clock (`elapsedMs`).
4. `scene.add.graphics()` / `text()` / `localStorage` are stubbed as inert no-ops.
5. `upstream/default.json` is copied verbatim from upstream `src/layouts/default.json` and drives the Masamura pin grid, walls, LCD cutout, and `startChakker` coordinates.
