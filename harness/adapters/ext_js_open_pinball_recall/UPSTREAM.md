# Upstream: mathieucaroff/open-pinball-recall (`ext_js_open_pinball_recall`)

- **Repository**: https://github.com/mathieucaroff/open-pinball-recall
- **Commit**: `67ce554ae9e9a9d51968c745e09611b112d7a38f`
- **License**: ISC
- **Language / Engine**: TypeScript headless grid ray-tracing pinball working-memory game (`src/logic/game.ts`, `src/logic/trail.ts`, `src/logic/round.ts`, `src/logic/bumperArray.ts`, `src/logic/start.ts`, `src/logic/grid.ts`, `src/util.ts`); React + Pixi.js UI is decoupled from pure logic.
- **Upstream test suite**: 8 files, 16 tests passed (`vitest run`).

## Determinism & Adapter Design

- Core gameplay logic (`src/logic/*`) accepts an injected `PRNG` (`() => number`) with zero `Math.random()`, `Date.now()`, or DOM dependencies.
- `adapter.mjs` loads unmodified upstream TypeScript directly on Node v22.24.0 (`--experimental-transform-types`) using an ESM `registerHooks` extensionless-`.ts` resolver and virtual stubs for the two type-only imports (`seedrandom` and `../config/config`).
- Each run deterministically seeds the game PRNG using a SHA-256-seeded Mulberry32 PRNG (`"opr:<difficulty>:<seed>"`) with zero external npm dependencies.
- Runs execute 7 adaptive rounds (`roundCount = 7`) using unmodified upstream `createGame()` and `resolveRound()`.
  - Note on upstream README vs code: for `4:5` (7 consecutive wins), `resolveRound()` scores `240 + 280 + 320 + 350 + 400 + 450 + 500 = 2540` (confirmed by `src/logic/round.test.ts`); the README's `3090` corresponds to 8 rounds (`2540 + 550`). Similarly, `7:12` over 7 wins scores `7890` in the current codebase.
- Actions are recorded as `{ round, guess_x, guess_y }` perimeter exit guesses.
- Double-run verification replays the recorded `actions` array inside a fresh game instance with identical seeding and asserts exact equality of `actions_sha256`, `state_sha256`, `determinism_hash`, `final_score`, and `frames_or_moves`.

## Policies Benchmarked (Seeds `1`, `42`, `1337`; Difficulties `4:5`, `7:12`)

1. `baseline_random_guess`: Deterministic seeded random valid perimeter exit guess.
2. `heuristic_straight_line`: Zero-memory baseline guessing the opposite perimeter cell directly across from entry (`createGame` enforces >= 2 bumpers on the ball path).
3. `tas_exact_raytrace`: Exact zero-error ray-tracing solver using unmodified upstream `bumperTurn`, `moveFromDirection`, and `opposite` to predict the exact exit slot on every round.

## Verification Summary (offloaded to `pro5kvrdma2`, Node v22.24.0)

| Difficulty | Seed | Baseline (`random`) | Heuristic (`straight`) | TAS (`exact_raytrace`) | Double-Run |
|:---|---:|---:|---:|---:|:---:|
| `4:5` | 1 | 0 (0/7) | 0 (0/7) | 2,540 (7/7) | PASS |
| `4:5` | 42 | 0 (0/7) | 0 (0/7) | 2,540 (7/7) | PASS |
| `4:5` | 1337 | 0 (0/7) | 0 (0/7) | 2,540 (7/7) | PASS |
| `7:12` | 1 | 0 (0/7) | 0 (0/7) | 7,890 (7/7) | PASS |
| `7:12` | 42 | 0 (0/7) | 0 (0/7) | 7,890 (7/7) | PASS |
| `7:12` | 1337 | 0 (0/7) | 0 (0/7) | 7,890 (7/7) | PASS |

All 18/18 replays passed independent double-run determinism verification.
