# Upstream: `gregfrazier/gakaga`

- **Repository:** https://github.com/gregfrazier/gakaga
- **Pinned Commit SHA:** `3758225c7d6f31203f3baee3e5ed0c0cf3ca892d`
- **License:** MIT License (`LICENSE`, copyright 2016 Greg Frazier). Upstream images under `Content/` are **not** copied or redistributed in this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch14/gakaga`
- **Pure Simulation JS File Loaded Unmodified in Node `vm`:**
  - `gakaga.js` (canvas dimensions `424x240` taken from `Gakaga.html`)

## Asset Isolation

- Zero images or HTML/CSS assets from upstream are copied into `harness/adapters/ext_js_gakaga/`.
- `document`, `window`, `Image`, `requestAnimationFrame`, `cancelAnimationFrame`, and Canvas 2D contexts are minimal headless in-memory stubs.

## Determinism Contract

- Unmodified `gakaga.js` runs inside a fresh Node.js `vm` context per episode.
- `Math.random()` inside the VM realm is replaced with a deterministic seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0`; `seed=42` for canonical runs, `seed=99` verified divergent).
- Each `step(token)` executes `applyAction(token)` -> `game.updateFrame()` -> `game.renderFrame()` at virtual `60 Hz`.
- Action tokens per 60 Hz tick:
  - Movement: `N` (neutral), `U`, `D`, `L`, `R`, `UL`, `UR`, `DL`, `DR`
  - Fire (`Space`, keyCode `32`): suffix `F` (e.g., `F`, `LF`, `RF`, `UF`, `DF`, `ULF`, `URF`, `DLF`, `DRF`); re-dispatched each tick when held because upstream resets `keyboard.f = false` inside `updateFrame()`.

## Known Upstream Quirks (Preserved Unmodified)

- **Off-screen bullet retention (`y > dims.height`):** Bullets move upward (`y -= 10`) while the culling check compares `y > dims.height` instead of `y < 0`, so fired bullets accumulate above the top edge (`max_bullets_seen=817` in the scripted run) and satisfy `bullet.y <= enemy.y` when enemies spawn at `y ∈ [-500, -1]`.
- **No right/bottom player clamp:** Upstream clamps only `x < 0` and `y < 0`.
- **One-tick delayed `gamerunning = false` on death:** Player health drops `90 -> 65 -> 40 -> 15 -> -10` on the 4th hit (`first_death_tick=2465`), and `gamerunning` flips `false` on the following `renderFrame()` (`frames_or_moves=2466`).
- **Good ending condition:** `score >= 5000` sets `gamerunning = false` and `goodending = true`.

## Strict Hard Arcade Clear Target (`save_earth_perfect_5000_nohit_noescape`)

- Reach upstream `goodending === true` with `score >= 5000` and `kills >= 100`
- **Zero escaped enemies** (`escaped === 0`, avoiding every `-10` escape penalty)
- **Zero hits / zero deaths** (`hits_taken === 0`, `health === 90`, `first_death_tick === null`)
- Within `max_ticks = 9000` (150 s @ 60 Hz)

## Verified Replays (`seed=42`, 60 Hz, double-run SHA-256 verified, `seed=99` divergent)

- `submissions/runs/ext_js_gakaga_baseline_noop_seed42.json`: `solved=false`, `goodending=false`, `score=-80`, `health=-10`, `wave_count=4`, `waves_cleared=3`, `kills=4`, `escaped=28`, `hits_taken=4`, `first_hit_tick=587`, `first_death_tick=2465`, `ticks=2466`, `seed99_diverged=true` (`score=-210`), `sha256:5977c29d5714a4c2d250d6f443d2d1c9d4df08dd730416430f233e7090e700bf`
- `submissions/runs/ext_js_gakaga_scripted_dodge_fire_seed42.json`: `solved=false`, `goodending=true`, `score=5170`, `health=90`, `wave_count=11`, `waves_cleared=10`, `kills=104`, `escaped=3`, `hits_taken=0`, `first_hit_tick=null`, `first_death_tick=null`, `ticks=2736`, `max_bullets_seen=817`, `seed99_diverged=true` (`score=5120`, `ticks=1841`), `sha256:8c74f41330e8353a9a8e55fdf3b2cc45647665bb2595735abb6cf7ead456ae9d`
