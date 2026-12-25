# Upstream Attribution: `okamyuji/space-invaders`

- **Repository**: https://github.com/okamyuji/space-invaders
- **License**: MIT License
- **Pinned Commit SHA**: `5a6993232cca68323bde23b1e6f3d740393e0f1b`
- **Runtime Dependencies**: 0 (pure TypeScript core in `src/core/` and `src/entities/`)
- **Redistributed Code/Assets**: None. `adapter.mjs` imports upstream TypeScript modules directly via Node v22 native type-stripping (`UPSTREAM_DIR`, defaulting to `/tmp/open-tas-ext-batch31/space-invaders` or `/tmp/open-tas-build-okamyuji-invaders`).

## Physics & Harness Notes

- Upstream `src/core/loop.ts` (`advance(world, input, dt)`) is pure functional and untouched.
- Exact upstream geometry from `src/main.ts`:
  - Field bounds: `x in [8, 490]`, `y in [0, 280]`, ground line `GROUND_Y = 256`
  - Player: `width = 22`, `y = 244`, `speed = 140 px/s`, `fireCooldown = 0.6s` (36 ticks at 60 Hz), `startingLives = 3`
  - Player bullet: `vy = -360 px/s`, `2x6` hitbox
  - Swarm: `5 x 11` (55 invaders per wave, 990 points per wave: row 0 = 30, rows 1–2 = 20, rows 3–4 = 10)
  - Bunkers: 4 shields at `x = [70, 170, 270, 370]`, `y = 210`, `22 x 12` grid (`cellSize = 2`)
- **Multi-wave & enemy-fire wrapper**: Upstream `advance()` implements full `invaderBullets` collision against bunkers and player as well as wave incrementing on clear, but `src/main.ts` has no enemy-fire RNG or multi-wave respawn loop. The headless adapter wraps `advance()` externally with:
  - A 3-wave campaign (`target_waves = 3`, max 165 kills / 2,970 points) preserving `score`, `hiScore`, `lives`, `player`, `bunkers`, and `fireCooldown` across wave clears.
  - Deterministic seeded invader fire via `LCG(1664525, 1013904223)` (seeds `42` and `99`), spawning bullets strictly through upstream `createBullet({ x, y, vy, owner: "invader" })`.
