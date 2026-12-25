# `ext_js_tetris_sprint_1200t` — High-Speed 40-Line Sprint (1,200-Tick Cap)

- **Upstream Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in upstream `LICENSE`)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_tetris/adapter.js`
- **Reference Adapter (read-only):** `harness/adapters/ext_js_tetris_sprint_1400t/`

## Strict Sprint Target

- **Level ID:** `sprint-40l-1200t`
- **Clear Condition:** Clear **>= 40 lines** within **1,200 ticks (20.00s @ 60 Hz)** with **zero top-out** (`rows_cleared >= 40 && playing === true && tick <= 1200`).
- **Baseline Reference:**
  - `ext_js_tetris_sprint_1400t` (`beam2_sprint`, `beam_width=24`): 1,354 ticks / 116 pieces on seed 42; 1,333 ticks / 128 pieces on seed 99 (both > 1,200t).
- **Adaptive 3-Phase High-Plateau Solver (`beam2_sprint_1200t`):**
  - Widens the 2-ply lookahead beam to `beam_width=32` (exhaustive over typical legal `(rot, x)` placements per piece, observing only `current` and `next` preview piece with zero RNG peeking).
  - Because `javascript-tetris` has no hard drop, soft-drop (`D`) accounts for ~75% of all ticks when stacking low. Raising the plateau blindly causes random-spawn top-outs (`maxHeight >= 17`).
  - Our 3-phase adaptive evaluation solves this trade-off:
    1. **Normal Sprint (`maxHeight < 15`, `rowsLeft > 10`):** stronger height reward (`aggregateHeight=1.2`), line-clear weight (`cleared=18.0`), and placement-tick penalty (`placementTicks=-10.0`).
    2. **Danger Recovery (`maxHeight >= 15`):** zeroes height reward, adds `dangerClearBonus=30.0`, relaxes `placementTicks` by `0.4x`, and applies a hard cliff penalty above `cliffHeight=15` (`cliffPenalty=-500.0`).
    3. **Finish Line (`rowsLeft <= 10`):** zeroes height reward and adds `finishLineBonus=40.0` to cross 40 rows cleanly.

## Determinism Contract

- Reuses `createTetrisEnv({ seed })` from `harness/adapters/ext_js_tetris/adapter.js` read-only.
- Each run executes unmodified upstream `stats.js` and inline `<script>` from `index.html` inside a fresh Node.js `vm` context.
- PRNG: Mulberry32 replacing `Math.random()` inside `vm`; canonical seeds: `42` and `99`.
- Clock: virtualized `Date.now` / `Date` advancing strictly by `dt = 1/60`s per tick from epoch `1700000000000`.
- Action tokens: `"U"` (rotate), `"R"` (right), `"D"` (soft drop 1 row), `"L"` (left), `"N"` (no input).
- Double-run verification: every run's full action sequence is replayed on a fresh `vm` instance and verified for exact SHA-256 hash match over `{game_id, commit_sha, level_id, seed, tick_rate_hz, score, rows, tick, pieces_locked, playing, solved, current, next, board, actions}`.
