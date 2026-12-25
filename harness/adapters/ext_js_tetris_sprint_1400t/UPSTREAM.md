# `ext_js_tetris_sprint_1400t` — High-Speed 40-Line Sprint (1,400-Tick Cap)

- **Upstream Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in upstream `LICENSE`)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_tetris/adapter.js`
- **Reference Adapters (read-only):** `harness/adapters/ext_js_tetris_hard/`, `harness/adapters/ext_js_tetris_beam2/`

## Strict Sprint Target

- **Level ID:** `sprint-40l-1400t`
- **Clear Condition:** Clear **>= 40 lines** within **1,400 ticks (23.33s @ 60 Hz)** with **zero top-out** (`rows_cleared >= 40 && playing === true && tick <= 1400`).
- **Baseline Reference:**
  - `ext_js_tetris_hard` (`pierre_dellacherie_1ply`): >2,100 ticks (missed 1,800t cap).
  - `ext_js_tetris_beam2` (`beam2_lookahead`, `beam_width=12`): 1,542 ticks / 116 pieces on seed 42; 1,579 ticks / 107 pieces on seed 99 (36/34 rows at 1,400t).
- **Speed Optimization Rationale:**
  - Because `javascript-tetris` has no hard-drop action (only 1-row soft drop `D`, left `L`, right `R`, rotate `U`, noop `N`), per-piece tick cost is dominated by fall distance (`lockY - startY`) plus rotation/horizontal alignment ticks minus free gravity drops during alignment.
  - Our `beam2_sprint` solver widens the 2-ply lookahead beam to `beam_width=24`, tracks exact `dt` and gravity-step acceleration across plies, combines Dellacherie board features (row/column transitions, holes, wells, bumpiness) with a stronger `placementTicks` penalty and high-plateau height shaping, and transitions to aggressive line-clear finishing near 40 rows.

## Determinism Contract

- Reuses `createTetrisEnv({ seed })` from `harness/adapters/ext_js_tetris/adapter.js` read-only.
- Each run executes unmodified upstream `stats.js` and inline `<script>` from `index.html` inside a fresh Node.js `vm` context.
- PRNG: Mulberry32 replacing `Math.random()` inside `vm`; canonical seeds: `42` and `99`.
- Clock: virtualized `Date.now` / `Date` advancing strictly by `dt = 1/60`s per tick from epoch `1700000000000`.
- Action tokens: `"U"` (rotate), `"R"` (right), `"D"` (soft drop 1 row), `"L"` (left), `"N"` (no input).
- Double-run verification: every run's full action sequence is replayed on a fresh `vm` instance and verified for exact SHA-256 hash match over `{game_id, commit_sha, level_id, seed, tick_rate_hz, score, rows, tick, pieces_locked, playing, solved, current, next, board, actions}`.
