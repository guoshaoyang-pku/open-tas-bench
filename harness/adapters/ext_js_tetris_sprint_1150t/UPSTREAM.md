# `ext_js_tetris_sprint_1150t` — High-Speed 40-Line Sprint (1,150-Tick Cap)

- **Upstream Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in upstream `LICENSE`)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_tetris/adapter.js`
- **Reference Adapter (read-only):** `harness/adapters/ext_js_tetris_sprint_1200t/`

## Strict Sprint Target

- **Level ID:** `sprint-40l-1150t`
- **Clear Condition:** Clear **>= 40 lines** within **1,150 ticks (19.17s @ 60 Hz)** with **zero top-out** (`rows_cleared >= 40 && playing === true && tick <= 1150`).
- **Baseline References:**
  - `ext_js_tetris_sprint_1400t` (`beam2_sprint`, `beam_width=24`): 1,354 ticks / 116 pieces on seed 42; 1,333 ticks / 128 pieces on seed 99.
  - `ext_js_tetris_sprint_1200t` (`beam2_sprint_1200t`, `beam_width=32`): `35/40` @ 1,200 ticks (uncapped: 41L @ 1,341t / 128p) on seed 42; 40L @ 1,196 ticks / 123p on seed 99.
- **Adaptive 3-Phase High-Plateau Solver (`beam2_sprint_1150t`):**
  - Exhaustive 2-ply lookahead beam (`beam_width=48`, observing only `current` and `next` preview piece with zero RNG peeking).
  - Pushes the normal-sprint plateau and placement-tick penalty much harder than `1200t` to cut soft-drop ticks below 9 ticks/piece (no hard drop exists in `javascript-tetris`):
    1. **Normal Sprint (`maxHeight < 16`, `rowsLeft > 8`):** aggressive height reward (`aggregateHeight=4.0`), stronger placement-tick penalty (`placementTicks=-16.0`), `cleared=20.0`, tighter `maxHeightPenalty=-70.0` above `maxHeightPenaltyStart=13`, and stronger transition/well shaping (`rowTransitions=-2.0`, `colTransitions=-5.0`, `wellSums=-1.8`, `bumpiness=-1.5`).
    2. **Danger Recovery (`maxHeight >= 16`):** zeroes height reward, adds `dangerClearBonus=35.0`, relaxes `placementTicks` by `0.4x`, and applies a hard cliff penalty above `cliffHeight=16` (`cliffPenalty=-500.0`).
    3. **Finish Line (`rowsLeft <= 8`):** zeroes height reward and adds `finishLineBonus=30.0` to cross 40 rows cleanly.
  - Single unified weight vector applied identically to both canonical seeds (`42` and `99`). Pushing the plateau to `dangerH=16` exposes the classic high-risk speed/survival trade-off: it clears seed 42 in **1,111 ticks (8.82 ticks/piece)** — 230 ticks faster than `1200t`'s uncapped finish — while topping out on seed 99 at **848 ticks**.

## Determinism Contract

- Reuses `createTetrisEnv({ seed })` from `harness/adapters/ext_js_tetris/adapter.js` read-only.
- Each run executes unmodified upstream `stats.js` and inline `<script>` from `index.html` inside a fresh Node.js `vm` context.
- PRNG: Mulberry32 replacing `Math.random()` inside `vm`; canonical seeds: `42` and `99`.
- Clock: virtualized `Date.now` / `Date` advancing strictly by `dt = 1/60`s per tick from epoch `1700000000000`.
- Action tokens: `"U"` (rotate), `"R"` (right), `"D"` (soft drop 1 row), `"L"` (left), `"N"` (no input).
- Double-run verification: every run's full action sequence is replayed on a fresh `vm` instance and verified for exact SHA-256 hash match over `{game_id, commit_sha, level_id, seed, tick_rate_hz, score, rows, tick, pieces_locked, playing, solved, current, next, board, actions}`.
