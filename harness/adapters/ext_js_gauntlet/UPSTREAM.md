# Upstream: `jakesgordon/javascript-gauntlet`

- **Repository:** https://github.com/jakesgordon/javascript-gauntlet
- **Pinned Commit SHA:** `2f9020dc642ba3bf98fd20a55015699a46e05f37c`
- **License:** MIT License (code, verified in `LICENSE`). Third-party media assets (sprites, sound effects, music) are **not** copied or redistributed in this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch6/javascript-gauntlet`
- **Pure Simulation JS Files Loaded Unmodified in Node `vm`:**
  - `js/game/vendor/state-machine.js`
  - `js/game/base.js`
  - `js/game/pubsub.js`
  - `js/game/key.js`
  - `js/game/math.js`
  - `js/gauntlet.js`

## Asset Isolation

- Zero images, audio files, or sprite sheets from upstream are copied into `harness/adapters/ext_js_gauntlet/`.
- Level geometry PNGs (8-bit RGB pixel maps encoding walls, doors, exits, generators, monsters, and treasures) are decoded strictly in-memory at runtime from the local upstream checkout using a pure Node `zlib` PNG decoder.
- Audio (`AudioFX`, `StubSound`), DOM (`$`, `document`, `window`), animation (`Animator`, `CSSStyleSubject`), and Canvas 2D contexts are minimal headless in-memory stubs.

## Determinism Contract

- All upstream simulation logic runs unmodified inside a fresh Node.js `vm` context per run (using the VM realm's native built-in constructors so `state-machine.js` `instanceof Array` checks remain exact).
- `Math.random()` inside the `vm` context is replaced with a deterministic seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0`; `seed=42` for canonical runs).
- `Date.now` and `new Date()` are virtualized from a fixed epoch (`1700000000000`), advancing strictly by `1000 / 60` ms per tick.
- `setTimeout` / `clearTimeout` and `requestAnimationFrame` / `cancelAnimationFrame` are replaced with deterministic virtual queues flushed strictly at virtual time inside `step()`.
- Action tokens per 60 Hz tick:
  - Movement: `U`, `D`, `L`, `R`, `UL`, `UR`, `DL`, `DR`, or `N` (neutral)
  - Fire weapon (hold Space): suffix `F` (e.g. `RF`, `UF`, `ULF`)
  - Use potion nuke (press Enter): `P` (e.g. `P`, `PUF`)

## Verified Replays (`seed=42`, Dungeon One / `level_index=8`, Warrior, 3600 ticks @ 60 Hz)

- `submissions/runs/ext_js_gauntlet_baseline_noop_seed42.json`: `score=0`, `health=380`, `generators=5`, `treasures=16`, `sha256:ef3d1d6cce2fc66252ae03d1a2c37df59758fb75fdc013d352bfbd074d1a3573`
- `submissions/runs/ext_js_gauntlet_scripted_combat_collect_seed42.json`: `score=940`, `health=340`, `generators=4`, `treasures=14`, `sha256:042912f6bb67595da0479e40e62242a3feaf53751aebb5fc4c32c530e0acc3fa`
