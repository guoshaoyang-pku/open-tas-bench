# Upstream Provenance — `ext_js_fantasy_td`

- **Repository:** `Karavayki/fantasy-tower-defense-web`
- **Commit SHA:** `3ff67835a6ba171f241c8bbff8781667179ce352`
- **License:** MIT (`Copyright (c) 2026 Andrei Kuznetsov`)
- **Simulation:** 60 Hz deterministic fixed-timestep (`STEP = 1/60`) isometric 20x15 tower defense engine (`src/core/`). Zero DOM, zero PixiJS in core logic. Uses seedable `sfc32` PRNG (`splitmix32`-seeded `Rng` class) for all gameplay randomness (`flyerRatio`, `laserRatio`, airship patrols/cloning, jumper cadence); cosmetic `fxRandom` does not affect gameplay state.
- **Game Mechanics:** 6 tower types (`machine_gun`, `elf_archer`, `crossbow`, `rifleman`, `artillery`, `airship`), 10 waves (215 total goblins), flying goblins (wave 3+), laser goblins that zap towers (wave 4+), bomber goblins (every 6th goblin, destroys up to 1 adjacent tower on death/escape), and cloning airships (up to 6 ships, explode on touch).
- **Build:** `build_core.mjs` strips TypeScript types via Node v22 built-in `module.stripTypeScriptTypes` (`mode: "transform"`), rewrites relative imports to `.mjs`, and prunes type-only imports across the 9 pure `src/core/` modules (zero external dependencies).
- **Determinism:** 100% deterministic replay verified via double-run SHA-256 (`determinism_hash` and `actions_sha256` match identically across independent runs from fresh `new Game(seed)` instances).
- **Levels / Seeds:**
  - `default_s42`: Default 20x15 10-wave map (`rng_seed: 42`).
  - `default_s99`: Default 20x15 10-wave map (`rng_seed: 99`).
- **Solvers:**
  - `baseline_default_bot`: Upstream `Bot` (`DEFAULT_PLAN`, `pauseBeforeWave = 1.0s`, road coverage minus crowding penalty) recorded as explicit tick-level `{ t, cmd }` actions.
  - `tas_spawn_speedrun`: Zero-pause spawn-camp TAS search (128 evals per seed: 48 coarse + 80 local mutations over build opener/loop plans and entrance-proximity weights).
- **Verification host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, zero GPU).
