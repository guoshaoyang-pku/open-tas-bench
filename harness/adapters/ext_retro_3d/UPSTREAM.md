# Upstream: `Sourdface/example-retro-3d`

- **Repository:** https://github.com/Sourdface/example-retro-3d
- **Pinned Commit SHA:** `42542436a6e7a135725e159adb4c6e6032dce976`
- **License:** MIT License (verified in `LICENSE.md`).
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch13/example-retro-3d`
- **Unmodified Upstream ES Modules Loaded in Node `vm.SourceTextModule`:**
  - `src/draw2d.js`
  - `src/draw3d.js`
  - `src/input.js`
  - `src/wall.js`
  - `src/player.js`
  - `src/coin.js`
  - `src/level.js`
  - (plus transitive imports `src/color.js`, `src/collision.js`, `src/debug.js`, `src/geom.js`, `src/util.js`)

## Asset & Code Isolation

- Zero upstream source files or media assets are copied into `harness/adapters/ext_retro_3d/`.
- `window`, `document`, `navigator`, and 2D `<canvas>` contexts are minimal headless in-memory stubs.
- `src/editor.js` (DOM editor UI) is excluded; all AABB physics, walls, jumping, `vyAirbrake`, and coin collection execute unmodified from upstream.

## Determinism Contract

- Each episode runs inside a fresh Node.js `vm.createContext()` + `vm.SourceTextModule` module graph (`node --experimental-vm-modules`).
- `Math.random()` inside the VM context is replaced with a seeded Mulberry32 PRNG.
- `Date.now()` / `new Date()` / `performance.now()` advance deterministically from epoch `1700000000000` by `1000 / 60` ms per tick.
- Exact upstream update order from `src/main.js`: `Input.preUpdate() -> Wall.update() -> Player.update() -> Coin.update() -> Input.update() -> Draw3D.update() -> Draw2D.update()`.
- Action tokens per 60 Hz tick: `L` (x-), `R` (x+), `U` (z+), `D` (z-), `A` (Space / jump), `N` (neutral). Note that `Input.update()` computes `justPressed` one tick after `Player.update()`, so agents must hold `A` across tick `t+1` and the upward arc to avoid triggering `vyAirbrake`.
- Because upstream `src/level.js` uses fixed coordinates and never invokes `src/rand.js`, the adapter deterministically perturbs the spawn `(x, z)` and adds 5 seeded high-altitude bonus coins (7 upstream + 5 seeded = 12 total) so `seed=42` and `seed=99` genuinely diverge.

## Strict Hard Platforming Clear Target (`retro3d_tower_full_clear_10coins_no_fall`)

- Reach the top of the far back-right tower goal zone (`x in [24, 28], z in [8, 16], y_bottom ≈ 14`, grounded)
- Collect `>= 10 / 12` coins (including elevated multi-platform coins)
- Zero out-of-bounds violations (`x in [0, 32], y in [0, 18], z in [-1, 17]`)
- Within `max_ticks = 900` (15 s @ 60 Hz)
- Scoring: `100` per coin + `500` for reaching the tower goal zone (`higher_is_better: true`).

## Verified Replays (`seed=42`, 60 Hz, double-run SHA-256 verified)

- `submissions/runs/ext_retro_3d_baseline_noop_seed42.json`: `solved=false`, `final_score=0`, `coins=0/12`, `reached_goal=false`, `ticks=900`, `sha256:7043aa68e43c7c01a1bc345e62afaeea44530492ad0303858fa593f267f94642`
- `submissions/runs/ext_retro_3d_scripted_jump_run_seed42.json`: `solved=false`, `final_score=1100`, `coins=6/12`, `reached_goal=true` (tick `196`), `max_altitude_y=6.25`, `ticks=900`, `sha256:493eff19148a2a85eb7ed364a73a5adff998aaf76ee360e7eaccea8646885373`
- **Seed Divergence Check (`seed=42` vs `seed=99`):** `diverged=true` (`sha256:493eff19...` / `coins=6` vs `sha256:16d0df96...` / `coins=7`).
