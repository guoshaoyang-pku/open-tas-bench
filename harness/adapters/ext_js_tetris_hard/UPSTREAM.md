# `ext_js_tetris_hard` — High-Speed 40-Line Sprint

- **Upstream Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in upstream `LICENSE`)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_tetris/adapter.js`
- **Local Checkout Reused (read-only):** `/tmp/open-tas-ext-batch3/javascript-tetris`

## Strict Hard Clear Target

- **Level ID:** `sprint-40l-1800t`
- **Clear Condition:** Clear **>= 40 lines** within **1,800 ticks (30.0s @ 60 Hz)** with **zero top-out** (`rows_cleared >= 40 && playing === true && tick <= 1800`).
- **Rationale:**
  - The standard `ext_js_tetris` task is saturated (its 1-piece greedy height/hole solver clears 892 lines in 36,000 ticks with zero top-out).
  - Under a 1,800-tick sprint cap, a theoretical minimum of 100 tetrominoes (400 blocks) is required to clear 40 lines.
  - Because `javascript-tetris` has no hard-drop action (only 1-row soft drop `D`, left `L`, right `R`, rotate `U`, noop `N`), every piece requires multiple frames of movement/rotation + gravity/soft-drop ticks.
  - Unoptimized 1-piece greedy heuristics (`pierre_dellacherie_1ply`) take >2,100 ticks to clear 40 lines and therefore honestly miss the cap (`solved: false`), leaving genuine headroom for multi-piece lookahead and frame-optimal routing TAS solvers.

## Determinism Contract

- Reuses `createTetrisEnv({ seed })` from `harness/adapters/ext_js_tetris/adapter.js` read-only.
- Each run executes unmodified upstream `stats.js` and inline `<script>` from `index.html` inside a fresh Node.js `vm` context.
- PRNG: Mulberry32 replacing `Math.random()` inside `vm`; canonical seeds: `42` and `99`.
- Clock: virtualized `Date.now` / `Date` advancing strictly by `dt = 1/60`s per tick from epoch `1700000000000`.
- Action tokens: `"U"` (rotate), `"R"` (right), `"D"` (soft drop 1 row), `"L"` (left), `"N"` (no input).
- Double-run verification: every run's full action sequence is replayed on a fresh `vm` instance and verified for exact SHA-256 hash match over `{game_id, commit_sha, level_id, seed, tick_rate_hz, score, rows, tick, pieces_locked, playing, solved, current, next, board, actions}`.

## Agents Evaluated

1. `baseline_noop`: emits `"N"` every tick (gravity only) until top-out or 1,800-tick cap.
2. `pierre_dellacherie_1ply`: 1-piece greedy Pierre Dellacherie 6-feature placement evaluator (landing height, eroded piece cells, row transitions, column transitions, holes, well sums) with zero lookahead.
