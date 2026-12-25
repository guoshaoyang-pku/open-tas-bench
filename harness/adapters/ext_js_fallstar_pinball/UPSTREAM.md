# Upstream: Charbo23/fallstar (`ext_js_fallstar_pinball`)

- **Repository**: https://github.com/Charbo23/fallstar
- **Commit**: `65a6eff43340ddcd6b44272f2ae864ae558d1892`
- **License**: MIT
- **Language / Engine**: TypeScript + hand-written fixed-timestep 1000 Hz pinball physics (`src/physics.ts`, `src/game.ts`, `src/table.ts`); Three.js rendering is decoupled from headless core.
- **Upstream test suite**: 12 files, 136 tests passed (`vitest run`), including 4-tier built-in AI benchmarks (`tests/players.ts`):
  - `乱按` (random mash): median 31,600 (mean 48,093, night 1.38)
  - `新手` (novice): median 564,740 (mean 858,732, night 6.25)
  - `普通` (regular): median 1,266,410 (mean 1,801,894, night 9.69)
  - `高手` (expert): median 4,540,620 (mean 5,626,246, night 17.5)

## Determinism & Adapter Design

- Core gameplay (`src/game.ts`, `src/physics.ts`, `src/table.ts`) contains zero `Math.random()`, `Date.now()`, or `performance.now()` calls. It uses an internal Lehmer LCG (`world.seed`, default `1`).
- `adapter.mjs` loads unmodified upstream TypeScript directly on Node v22.24.0 (`--experimental-transform-types`) via an ESM `registerHooks` extensionless-`.ts` resolver.
- Each run explicitly seeds both `game.world.seed` and `Math.random` (defensive patch) with the run's `rng_seed`.
- Simulation runs at **125 Hz** (`dt = 0.008s` = `2 × SLICE` = `8 × STEP`), `max_seconds = 900` (112,500 ticks, matching upstream `tests/play.test.ts`).
- Actions are recorded as compact edge-triggered `{ tick, action: "press"|"release", control: "left"|"right"|"plunge" }` events.
- Double-run verification replays the recorded `actions` array inside a fresh `new Game()` instance with identical seeding and asserts exact equality of `actions_sha256`, `state_sha256`, `determinism_hash`, `final_score`, and `frames_or_moves`.

## Policies Benchmarked (Seeds `1`, `42`, `1337`)

1. `baseline_random_mash`: Random flipper mashing and plunge charge (upstream `乱按` tier).
2. `upstream_expert_ai`: Upstream best built-in AI tier (`高手`: `ERROR=0.018s`, `LAPSE=0.03`, `NOTICE=0.95`, gate shifting + aimed launch, no chain targeting or exact rollout window).
3. `tas_exact_lookahead`: Zero-noise, zero-lapse TAS solver using exact `world.clone()` forward rollout over the flipper contact window, chain-aware star valuation (`g.worth`), exact plunger aiming (`AIM[g.aim]`), immediate top-gate shifting, lowest-ball twin-ball prioritization, and optimal gift priority (`guard > double > lamp > meteor > steady > star`).

## Verification Summary (offloaded to `pro5kvrdma2`, Node v22.24.0)

| Seed | Baseline (`乱按`) | Upstream Expert (`高手`) | TAS (`tas_exact_lookahead`) | Double-Run |
|---:|---:|---:|---:|:---:|
| 1 | 14,870 (N1) | 1,533,400 (N11) | 19,846,110 (N35) | PASS |
| 42 | 101,480 (N3) | 10,470,360 (N25) | 24,700,100 (N38) | PASS |
| 1337 | 46,530 (N2) | 4,512,860 (N17) | 24,406,160 (N35) | PASS |

All 9/9 replays passed independent double-run determinism verification and `scripts/validate_submission.py`.
