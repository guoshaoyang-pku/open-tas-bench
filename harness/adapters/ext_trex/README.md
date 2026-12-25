# `ext_trex` — Headless Deterministic Node.js Adapter for `wayou/t-rex-runner`

- **Upstream repo**: `https://github.com/wayou/t-rex-runner` (BSD-3-Clause)
- **Pinned SHA**: `5455bfa408ec6b707c7300ff194b7390733a766d`
- **Upstream path**: `/tmp/open-tas-ext-batch2/t-rex-runner` (override with `TREX_UPSTREAM_DIR`)
- **Upstream code modified?**: No — unmodified `index.js` is executed inside a fresh `node:vm` context with `window === globalThis`.

## Headless Determinism Contract
- **Virtual clock**: Fixed `60 Hz` (`1000 / 60` ms per tick), backing `performance.now()`, `Date.now()`, `requestAnimationFrame`/`cancelAnimationFrame`, and virtualized `setTimeout`/`setInterval`.
- **Seeded PRNG**: `mulberry32(seed)` injected as `Math.random` inside the VM context (`seed=42`).
- **DOM / Canvas / Audio stubs**: Minimal `document`, `window`, `2d` canvas context, `offline-resources-1x`/`2x` image stubs, `audio-resources` template + no-op `AudioContext`, and event targets supporting `{ handleEvent }`.
- **Intro transition**: Setting `containerEl.style.webkitAnimation` to upstream `'intro .4s ease-out 1 both'` schedules a deterministic `webkitAnimationEnd` event at `now + 400` ms so upstream `Runner.prototype.startGame()` runs unmodified.
- **Action encoding**: `0` = noop, `1` = jump (`Space`, keyCode 32), `2` = duck (`Down`, keyCode 40), dispatched as real `keydown`/`keyup` transitions to `document`.

## Usage
```bash
# Run both agents, double-run + replay-only SHA-256 verify, and emit canonical JSONs
node harness/adapters/ext_trex/run_trex.mjs

# Replay-only verification of an existing submission JSON
node harness/adapters/ext_trex/run_trex.mjs --verify submissions/runs/ext_trex_baseline_noop_seed42.json
node harness/adapters/ext_trex/run_trex.mjs --verify submissions/runs/ext_trex_reactive_jump_seed42.json
```

## Verified Results (`seed=42`, `60 Hz`, `max_ticks=3600`)
| Agent | Output | Score (`distance_score`) | Frames | Crashed | Determinism Hash |
|---|---|---:|---:|:---:|---|
| `ext_trex_baseline_noop` | `submissions/runs/ext_trex_baseline_noop_seed42.json` | 47 | 334 | Yes | `sha256:0058a882081b90ed811c26eea64daa2a493db110b9e43f08bdffbf0168949566` |
| `ext_trex_reactive_jump` | `submissions/runs/ext_trex_reactive_jump_seed42.json` | 858 | 3600 | No | `sha256:e119d60f9a337ca12e2a708b19c4fab7df71bcff5962f2f28e2d3ab8fc8e1669` |
