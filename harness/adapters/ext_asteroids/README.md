# ext_asteroids (`dmcinnes/HTML5-Asteroids`) Headless Deterministic Adapter

Headless Node.js `vm` adapter driving unmodified upstream `vector_battle_regular.typeface.js` and `game.js` from [`dmcinnes/HTML5-Asteroids`](https://github.com/dmcinnes/HTML5-Asteroids) (MIT license, pinned commit `930301cbda83ed3b120f64b801d937d077ee2da0`).

## Determinism & Fidelity

- **No upstream edits**: Loads `vector_battle_regular.typeface.js` and `game.js` verbatim from `/tmp/open-tas-ext-batch3/HTML5-Asteroids` (override via `ASTEROIDS_UPSTREAM_DIR`) after verifying `git rev-parse HEAD` matches the pinned SHA.
- **Real collision math**: Stubs `$.browser.mozilla = true` so `Sprite.checkCollision` executes upstream's built-in `pointInPolygon(px, py)` instead of `canvas.isPointInPath`.
- **jQuery/DOM/Canvas/Audio stubs**: Replicates jQuery 1.4.1 `$.extend(true, ...)` plain-object/array deep cloning for asteroid splitting, plus minimal `CanvasRenderingContext2D`, `Audio`, and `window` bindings.
- **Virtual clock & RNG**: Steps `requestAnimationFrame` at a fixed 60 Hz (`DT_MS = 1000 / 60`) with virtualized `Date.now()` and seeded `mulberry32` `Math.random()` (`seed=42` default).
- **Double-run replay verification**: Run 1 runs the policy and records every frame's key action string (`actions[]`); Run 2 instantiates a fresh `vm` context and replays `actions[]` directly without consulting the policy, verifying identical `determinism_hash`, `final_score`, and `frames_or_moves`.

## Usage

```bash
node harness/adapters/ext_asteroids/run_asteroids.mjs
```

Optional environment variables:
- `ASTEROIDS_UPSTREAM_DIR` (default: `/tmp/open-tas-ext-batch3/HTML5-Asteroids`)
- `ASTEROIDS_SEED` (default: `42`)
- `ASTEROIDS_MAX_TICKS` (default: `3600`, 60 s at 60 Hz)

## Verified Runs (seed `42`, `3600` frames at `60 Hz`)

| Agent | Score | Lives Left | Determinism Hash |
|---|---:|---:|---|
| `ext_asteroids_baseline_spin_shoot` | `1480` | `1` | `sha256:a400d29dba82eccf5cf1354d2a65aa2c736fd75780ecd8a0d89bd55f2f537d05` |
| `ext_asteroids_aim_dodge_solver` | `7140` | `1` | `sha256:a280dc8d1fba21da02b0f6a8a9043f2a289f63f1b33d6cbad818b8ac710f1892` |
