# Upstream: `ersingvn/ludra`

- **Repository**: `https://github.com/ersingvn/ludra`
- **Commit**: `2787bb9a` (Batch 37)
- **License**: MIT
- **Language / Engine**: TypeScript / Node.js v22, deterministic fixed-timestep (60 Hz) game engine with headless `World` simulation (`@ludra/core`, `@ludra/cli/game`)
- **Upstream test suite**: 709 passed, 0 failed, 10 skipped (186 suites, 29.67s)
- **Build**: `tsc -b` (0 errors)

## Determinism Audit
- Core simulation loop (`World.step`, `FIXED_DT = 1/60`) is deterministic and uses a seeded mulberry32 PRNG initialized from `scene.world.seed`.
- Adapter seeds each run by shallow-cloning `scene.world` with `rng_seed` without modifying any upstream files or game physics.
- Double-run verification executes two independent fresh `World` instances from frame 0 and asserts exact equality of `determinism_hash` (SHA-256 of canonical final world snapshot), `actions_sha256`, `won`, `score`, `deaths`, and `frame`.

## Selected Decoupled Examples
1. `clockwork-keep` (2D mechanical platformer with moving lift, gliding platform, lantern/gate trigger, spike pit, 4 coins)
2. `key-quest` (2D dungeon platformer with jump pad, key, locked door, chaser slime, 20s clock)
3. `moonlit-shrine` (3D platformer with rising/sinking pillars, wisp stomp, spirit spring, moon gate, 6 shards)

## Reproducing
```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 node harness/adapters/ext_js_ludra/solver.mjs
```
