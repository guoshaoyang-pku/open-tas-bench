# RomaRogov/scenoco-three Adapter (`ext_js_scenoco_three`)

- **Upstream Repo**: `https://github.com/RomaRogov/scenoco-three`
- **Commit**: `b3e893a7687a77308e328b6ab6162015699a46e05f37c` (`b3e893a7`)
- **License**: MIT
- **Engine**: Headless fixed-timestep deterministic Node.js simulation (no WebGL/DOM), faithful to upstream TypeScript physics, constants, and level data.
- **Included Games (3 decoupled example games)**:
  - `breakout` (`examples/breakout/`): 3-level campaign (`NEON GRID`, `FORTRESS`, `GAUNTLET`), constant-speed ball with paddle steering (`steer = 62 deg`, `MIN_VERTICAL = 0.21`), multi-hit bricks, combo multiplier (`50 * hits * combo`), `wide`/`slim`/`laser`/`multi` pickups, 3 lives.
  - `race` (`examples/race/`): Closed Catmull-Rom 10-knot track (`Race.tsx`), 3-lap time trial using exact `ArcadeCar.ts` physics (`topSpeed = 34`, `acceleration = 14`, `braking = 28`, `turnRate = 1.7`, `fullTurnSpeed = 9`, `grip = 7`, `grassTopSpeed = 0.45`, `KERB_EDGE = 5.9`).
  - `td` (`examples/td/`): `meadow` (`Greenvale`) 8-wave tower defense using exact `TOWERS`, `ENEMIES`, `REFUND = 0.7`, `LEVELS.meadow` path (scale `0.25`), 21 build pad coordinates (`worlds.tsx`), projectile flights (`lob`/`homing`), frost slow, splash damage, early wave call bonus, and wave gate clear bonus.
- **Determinism**: Zero `Math.random` usage; seeded `mulberry32` PRNG used only for initial jitter/enemy lane offsets (`Random.range(-0.45, 0.45)` in `Enemy.ts`). Every run is double-run SHA-256 verified (`verified_double_run: true`).
