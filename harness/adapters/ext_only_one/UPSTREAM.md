# Upstream: `js13kGames/only-one`

- **Repository:** https://github.com/js13kGames/only-one
- **Pinned Commit SHA:** `93fa08f5f725388f57a27f762704d524fc017969`
- **License:** MIT (verified in `LICENSE`, Copyright (c) 2023 Cemal Gönültaş)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch8/only-one`
- **Bundle Loaded Unmodified in Node `vm`:**
  - `game.min.js` (self-contained bundle of `Kontra.js v9.0.0`, `main.js`, and `ZzFXMicro v1.2.1`)

## Determinism Contract

- `game.min.js` is executed unmodified inside a fresh Node.js `vm` context per episode, with a tiny in-memory read-only instrumentation bridge injected immediately before `ve.start();` (on-disk upstream files are never modified).
- **Seeded RNG:** `Math.random` inside the VM sandbox is replaced with a deterministic `mulberry32(seed)` PRNG (covering enemy spawn edge/position, swordsman speed `randInt(1, 3)`, archer spawn `chance(archerChance)`, and ZzFX noise).
- **Virtualized Clock & rAF:**
  - `requestAnimationFrame` queues frame callbacks instead of scheduling wall-clock frames. Each `step(action)` advances virtual time by `DELTA = 1000 / 60` ms and invokes queued callbacks once through Kontra's own `GameLoop`.
  - `performance.now()` and `Date.now()` return the virtualized monotonic timestamp (starting at `0` ms, incrementing by `1000 / 60` ms per tick).
- **Headless Stubs:** Minimal `document`, `window`, `HTMLCanvasElement`, 2D canvas context (`measureText` returns fixed deterministic widths), `Path2D`, and no-op Web `AudioContext` (so ZzFX executes deterministically without audio hardware).
- **Real, Non-Trivial Clear Condition (`solved: true`):**
  - Clear **all 5 levels** (`level === 5`, 48 total enemies: L1=3, L2=5, L3=5 w/ 30% archers, L4=15 w/ 40% archers, L5=20 w/ 50% archers) on a **single 3-HP life** (`hp <= 0` immediately terminates the episode as a loss — no level-restart retries).
  - Primary metric: `kills` (sword kills strictly counted via upstream `playSound("hit")`, higher is better; max 48).
  - Per-tick action encoding:
    - `"N"` -> no keys, no attack
    - `"SPACE"` -> press `Space` (starts / advances from level wait screen)
    - `"<keys>@<mx>,<my>"` -> e.g. `"W,D,ATK@380,220"` where `<keys>` is a comma-separated subset of `W`, `A`, `S`, `D` (movement), `SPACE`, and `ATK` (pointer click / sword swing), and `mx,my` are integer canvas-space aim coordinates (`0..640`).
