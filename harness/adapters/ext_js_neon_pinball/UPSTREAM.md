# Upstream: ronpicard/neon-pinball (`ext_js_neon_pinball`)

- **Repository**: https://github.com/ronpicard/neon-pinball
- **Commit**: `649f9e341b99f4fa80d9ec7b4ac28fcfaca76da2` (`2026-09-20 07:55:27 -0500` — "Set the machine in an arcade, cut the glare, and fit phones")
- **License**: MIT
- **Language / Engine**: TypeScript + pure fixed-timestep 480 Hz pinball physics (`src/game/physics.ts`, `src/game/rules.ts`, `src/game/table.ts`, `src/game/autoplay.ts`); Three.js rendering is fully decoupled from headless core.
- **Upstream test suite**: 5 files, 91 tests passed via native `node --experimental-strip-types --test src/game/*.test.ts` with zero `npm install`.

## Determinism & Adapter Design

- Core gameplay (`src/game/`) is strictly deterministic with zero `Math.random()`, `Date.now()`, or `performance.now()` calls.
- `adapter.mjs` loads unmodified upstream TypeScript directly on Node v22.24.0 (`--experimental-strip-types`).
- Each run defensively patches `Math.random` with a seeded Lehmer LCG and steps at the exact upstream physics tick rate (**480 Hz**, `FIXED_DT = 1 / 480`), `max_seconds = 600` (matching upstream `scripts/simulate.ts`).
- Actions are recorded as compact edge-triggered `{ tick, action: "press"|"release", control: "left"|"right"|"plunger" }` events.
- Double-run verification replays the recorded `actions` array inside a fresh `createTableState` + `createGame` instance with identical seeding and asserts exact equality of `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, and `frames_or_moves`.

## Policies Benchmarked (Seeds `1`, `42`, `1337`)

1. `baseline_random_mash`: Seeded random flipper mashing and random plunge pull (`0.55..1.00`).
2. `upstream_bot`: Unmodified upstream attract-mode bot (`botInput` in `src/game/autoplay.ts`), with `startTimeOffset` matched across policies (`0s`, `11.3s`, `22.6s`).
3. `tas_lookahead_search`: Zero-noise TAS flipper-timing solver using exact `TableState`/`GameState` forward rollouts over a **2.0s horizon** across delay candidates `[0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 28, 34, 40, 48]` ticks (0–100 ms at 480 Hz), prioritizing `rampMade` (triggering 3-ball Multiball & Jackpots), `saucerCapture`, `drop`, `standup`, `spinner`, and drain avoidance.

## Verification Summary (offloaded to `pro5kvrdma2`, Node v22.24.0)

| Seed | Baseline (`baseline_random_mash`) | Upstream Bot (`upstream_bot`) | TAS (`tas_lookahead_search`) | Double-Run |
|---:|---:|---:|---:|:---:|
| 1 | 84,590 (0R) | 66,730 (1R) | 898,150 (10R) | PASS |
| 42 | 54,850 (1R) | 75,310 (2R) | 533,480 (8R) | PASS |
| 1337 | 36,520 (0R) | 62,760 (2R) | 132,490 (0R) | PASS |

All 9/9 replays passed independent double-run determinism verification and `scripts/validate_submission.py`.
