# `ext_js_tetris_beam2_1400t` — Ultra-Tight 40L / 1,400-Tick Sprint Target (`sprint-40l-1400t`)

- **Upstream Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in upstream `LICENSE`)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_tetris/adapter.js`
- **Local Checkout Reused (read-only):** `/tmp/open-tas-ext-batch3/javascript-tetris`

## Task & Target

- **Level ID:** `sprint-40l-1400t`
- **Clear Condition:** Clear **>= 40 lines** within **1,400 ticks (23.33s @ 60 Hz)** with **zero top-out** (`rows_cleared >= 40 && playing === true && tick <= 1400`).
- **Context / Prior Thresholds:**
  - `ext_js_tetris_hard` (`pierre_dellacherie_1ply`, 1,800 ticks): seed `42` -> 33 rows (`solved: false`); seed `99` -> 32 rows (`solved: false`).
  - `ext_js_tetris_beam2` (`beam2_lookahead`, 1,800 ticks): seed `42` -> 40 rows in 1,542 ticks / 25.70s (`solved: true`); seed `99` -> 40 rows in 1,579 ticks / 26.32s (`solved: true`).
  - Tightening the cap to **1,400 ticks (23.33s)** makes this target non-saturated for `beam2_lookahead`.

## Solver Method (`beam2_lookahead`)

- Deterministic 2-ply lookahead search (`beam_width = 12`) using both `current` and `next` preview pieces.
- Simulates exact upstream `update(dt)` tick timing (`handle(action)` before gravity `dt += 1/60; if (dt > step) { dt -= step; drop(); }`) for each legal `(targetDir, targetX)` placement plan.
- Heuristic combines cleared lines (with an endgame boost within 8 rows of target), aggregate height, holes, bumpiness, row/column transitions, well sums, a quadratic max-height penalty above row 14, and exact placement ticks (`placementTicks: -4.0`).

## Quick Parameter Sweep (Why `beam_width=12` Canonical Config Was Kept)

Tested aggressive high-stack / placement-tick variants against the 1,400-tick cap:
- `orig_b12` (`beam_width=12`, canonical weights): seed `42` -> **36L / 1,400t / 105p** (`tick_cap`); seed `99` -> **34L / 1,400t / 96p** (`tick_cap`) — **70 total rows, zero top-out**.
- `orig_b24` (`beam_width=24`, canonical weights): seed `42` -> 36L / 1,400t / 105p; seed `99` -> 34L / 1,400t / 111p (same rows, more pieces on seed 99).
- `pt6_cl18_b20` (`placementTicks=-6, cleared=18, beam_width=20`): seed `42` -> 37L / 1,400t / 113p; seed `99` -> 29L / 1,400t / 99p (66 total rows).
- Higher-stack variants (`maxHeightPenaltyStart=16..18`, `aggregateHeight=0.5..1.0`) topped out early (`0L`–`8L`).

## Determinism Contract

- Reuses `createTetrisEnv({ seed })` from `harness/adapters/ext_js_tetris/adapter.js` read-only.
- Runs unmodified upstream `stats.js` and inline `<script>` from `index.html` inside a fresh Node.js `vm` context per run.
- PRNG: Mulberry32 (`seed=42`, `seed=99`); virtual clock `dt = 1/60`s from epoch `1700000000000`.
- Double-run verification: every replay's full action sequence is re-executed on a fresh `vm` instance and verified for exact SHA-256 hash match.

## Verified Results

| Seed | Solved | Rows | Pieces | Avg Ticks/Piece | Score | Tick (Cap: 1400) | End Reason | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `42` | `false` | 36 | 105 | 13.33 | 4,750 | 1,400 | `tick_cap` | `sha256:fc997ca03b38fb06e58d950c624c685627c0f9d2b7b1bc957bee39fe79e41ba2` |
| `99` | `false` | 34 | 96 | 14.58 | 4,360 | 1,400 | `tick_cap` | `sha256:fe523e234c0b33983ae036cf193dff4ff9de064485872081930c7f16de819a94` |
