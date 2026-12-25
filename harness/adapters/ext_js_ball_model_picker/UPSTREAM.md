# Upstream: `zanwei/ball-model-picker`

- **Repository:** https://github.com/zanwei/ball-model-picker
- **Pinned Commit SHA:** `0ed121fa1a1839b3fa6e80025d1208088861247a` (`0ed121fa1a18`)
- **License:** MIT License (Copyright (c) 2026 zanwei, verified in `LICENSE`)
- **Local Checkout:** `/tmp/open-tas-ext-ball-model-picker`
- **Core Module Loaded Unmodified:**
  - `src/pinball-physics.js` (dynamically imported verbatim via `pathToFileURL`; zero edits to upstream files).

## Important Disclosure: No Native Flippers or Score Counter

Upstream `zanwei/ball-model-picker` is a zero-dependency Web Component that uses a 240 Hz Plinko/pinball physics engine (`src/pinball-physics.js`) as a reasoning-effort picker (`Auto`, `Light`, `Medium`, `High`, `Extra High`, `Ultra`). It has **no native flippers** and **no native score counter**.

To evaluate deterministic control and scoring inside `open-tas-bench`, `adapter.js` adds two clearly bounded, adapter-side virtual extensions (documented in every replay's `notes` and `extra.adapter_virtual_extensions`):

1. **Bounded Virtual Horizontal Nudge:**
   - Per-tick action space: `-1` (left nudge), `0` (noop), `1` (right nudge).
   - Active **only** while `state.mode === 'play'` (ignored during pocket capture).
   - Bounded impulse: `±12 px/s` added to `state.vx`.
   - Minimum cooldown: `20` ticks (`~83.33 ms` at `240 Hz`).
   - Hard cap: `12` nudges per episode.
2. **Virtual Score Counter (`metric_label: "virtual_score"`, `higher_is_better: true`):**
   - `+10` points per peg impact (`events.impacts.length`).
   - `+25` points per unique peg contacted.
   - Landing pocket bonus: `[10, 20, 40, 80, 150, 300]` for pockets `0..5` (`Auto` .. `Ultra`).

## Board Geometry & Determinism Contract

- Canonical board matches upstream `src/ball-model-picker.js` and `tests/pinball-physics.test.js`:
  - `width = 378`, `height = 170`, `pocketTop = 131`, `ballRadius = 8`
  - `27` pegs in 5 staggered rows (`[5, 6, 5, 6, 5]`, `radius = 4.5`)
  - Fixed timestep: `1 / 240 s` (`240 Hz`), `maxPlayTime = 3.5 s`, safety cap `maxTicks = 1440` (`6.0 s`)
- Seeded LCG PRNG injected via upstream's `random` parameter:
  `state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296;`
- Canonical seed: `1337` (double-run SHA-256 verified for both `baseline_noop` and `scripted_timing_nudge`).
- Divergence check seed: `42` (verified distinct trajectory checksum and determinism hash vs `seed=1337`).
