# Upstream: `js13kGames/roygbiv`

- **Repository:** https://github.com/js13kGames/roygbiv
- **Pinned Commit SHA:** `21f7817c41045a93187375176d0a4f9f3050055b`
- **License:** MIT License (verified in `LICENSE`).
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch13/roygbiv`
- **Source File Loaded Unmodified in Node `vm`:**
  - `src/index-80.html` (single inline `<script>` block extracted verbatim at load time; zero upstream assets copied)

## Asset Isolation

- Zero images, audio files, CSS, or font files from upstream are copied into `harness/adapters/ext_roygbiv/`.
- All sprites and the 3x5 bitmap font are generated procedurally in-memory inside `src/index-80.html`.
- Canvas 2D context (with Safari-normalized `font` setter matching upstream `test/harness.js`), minimal DOM, `requestAnimationFrame` queue, and throwing `AudioContext` stub are lightweight headless in-memory stubs.

## Determinism Contract

- All upstream game logic runs unmodified inside a fresh Node.js `vm` context per run.
- Note on RNG: upstream `src/index-80.html` uses fixed-seed `mulb(77)` / `mulb(11)` PRNGs for map props and title stars, while runtime spawns, upgrade shuffles, initial red-band upgrade, and pellet spread call `Math.random()`. Inside our VM realm, `Math.random` is replaced with a deterministic seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0`; `seed=42` for canonical runs).
- `requestAnimationFrame` timestamps advance strictly by `1000 / 60` ms per tick (`dt = 0.016666...` s, below the game's `0.05` s clamp). `setInterval` and `setTimeout` are deterministic no-ops.
- Setup invokes upstream `start()` once so tick 0 is the first live combat tick (`mode='play'`, `lvl=1`, `lit=1`).
- Action tokens per 60 Hz tick:
  - Movement (`W`/`A`/`S`/`D`): `N`, `U`, `D`, `L`, `R`, `UL`, `UR`, `DL`, `DR`
  - Upgrade card select (when `mode === 'up'`): `1`, `2`, `3`
  - Aiming and shotgun firing are automatic in upstream when an enemy is within range.

## Strict Hard Clear Target (`full_spectrum_boss_perfect_speed150`)

- Unlock all 7 colour bands (`lvl === 7`)
- Defeat the 7-phase boss (`mode === 'win'`, `boss_defeated === true`)
- `kills >= 100`
- Zero hits taken (`hits_taken === 0`, `wdHit === 0`, `lit >= 7` — `UNTOUCHED_ARCH` + `PERFECT_PRISM`)
- Within `max_ticks = 9000` (150 s @ 60 Hz, matching upstream's `SPEED_OF_LIGHT` threshold)

## Verified Replays (`seed=42`, 60 Hz, double-run SHA-256 verified)

- `submissions/runs/ext_roygbiv_baseline_noop_seed42.json`: `solved=false`, `mode=up`, `kills=35`, `lvl=1/7`, `lit=1`, `hits=0`, `death_tick=null`, `boss_phase=0`, `ticks=9000` (`29.845s` play time before pausing on Band 2 level-up screen), `achievements=["FIRST_BLOOD"]`, `sha256:cac4922694a0ccb53d20b63b6ec7cf14833e53b4b09e3a6469f2f09eb5e4ea82`
- `submissions/runs/ext_roygbiv_scripted_dodge_fire_seed42.json`: `solved=false`, `mode=dead`, `kills=191`, `lvl=7/7`, `lit=0`, `hits=9`, `death_tick=7663`, `boss_phase=0`, `boss_min_hp=322`, `ticks=7663` (`118.715s`), `achievements=["FIRST_BLOOD","HUNDRED_HORNS","PAINT_IT_BACK","FULL_SPECTRUM","THIN_RED_LINE"]`, `upgrades=["WIDE LOAD","SPRINT","MAGNET","DOWNPOUR","HALO","PRISM"]`, `sha256:9c5c404935443572fef52c9070949c1a4d72fd37511df0d33981d6744b67821d`
