# `ext_racer` — Headless Deterministic Adapter for `jakesgordon/javascript-racer`

- **Upstream repo**: https://github.com/jakesgordon/javascript-racer
- **License**: MIT (`LICENSE`)
- **Pinned commit**: `3e8a060b5900755db27f899612a74a77427c853e`
- **Default clone path**: `/tmp/open-tas-ext-batch3/javascript-racer`
- **Variant**: `v4.final.html` (full curves, hills, bumps, sprites, 200 traffic cars)
- **Simulation step**: fixed `dt = 1/60s` (`tick_rate_hz = 60`)

## Files

- `adapter.js` — Headless Node.js `vm` wrapper with minimal DOM/Canvas/`HTMLElement`/`Stats` stubs, seeded Mulberry32 `Math.random`, virtualized `Date.now`/`Date`, `Game.run` interception, and SHA-256 canonical state hashing.
- `run_and_verify.js` — Runs `hold_up_baseline` and `apex_steer_solver` on `v4_final_lap1` (`seed = 42`), double-run verifies both by replaying `actions[]` in fresh VM contexts, and writes canonical replay JSONs under `submissions/runs/ext_racer_*.json`.

## Action Encoding

Each element of `actions[]` is a compact per-frame string at 60 Hz:

- `U`: accelerate (`keyFaster`)
- `D`: brake (`keySlower`)
- `L`: steer left (`keyLeft`)
- `R`: steer right (`keyRight`)
- `N`: coast/no input (combined examples: `UL`, `UR`)

## Reproduce

```bash
node harness/adapters/ext_racer/run_and_verify.js
python3 scripts/validate_submission.py
```

## Notes

- Zero external npm dependencies; runs directly on Node.js (`v26.3.0` verified).
- Commits and upstream source files are verified against pinned SHA `3e8a060b5900755db27f899612a74a77427c853e` on environment creation.
