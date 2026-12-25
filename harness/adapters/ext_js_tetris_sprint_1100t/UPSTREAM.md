# `ext_js_tetris_sprint_1100t` — High-Speed 40-Line Sprint (1,100-Tick Cap)

- **Upstream Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in upstream `LICENSE`)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_tetris/adapter.js`
- **Reference Adapter (read-only):** `harness/adapters/ext_js_tetris_sprint_1150t/`

## Strict Sprint Target

- **Level ID:** `sprint-40l-1100t`
- **Clear Condition:** Clear **>= 40 lines** within **1,100 ticks (18.33s @ 60 Hz)** with **zero top-out** (`rows_cleared >= 40 && playing === true && tick <= 1100`).
- **Baseline References:**
  - `ext_js_tetris_sprint_1400t` (`beam2_sprint`, `beam_width=24`): 1,354t / 116p on seed 42; 1,333t / 128p on seed 99.
  - `ext_js_tetris_sprint_1200t` (`beam2_sprint_1200t`, `beam_width=32`): 35/40 @ 1,200t (uncapped: 41L @ 1,341t / 128p) on seed 42; 40L @ 1,196t / 123p on seed 99.
  - `ext_js_tetris_sprint_1150t` (`beam2_sprint_1150t`, `beam_width=48`): 40L @ 1,111t / 126p on seed 42; `top_out` @ 848t (20L / 82p) on seed 99.
- **Tuned Unified Solver (`beam2_sprint_1100t`, `beam_width=64`):**
  - Strictly online 2-ply lookahead beam using only `current` and `next` preview piece (zero RNG peeking), with exact placement-tick simulation and a single unified weight vector applied identically to both canonical seeds (`42` and `99`).
  - Parallel randomized mutation search across `worker_threads` tuned `aggregateHeight=4.62`, `holes=-18.89`, `colTransitions=-3.85`, `wellSums=-2.01`, `maxHeightPenalty=-62.07` (start `13`), `cliffHeight=17`, `cliffPenalty=-416.26`, `dangerH=16`, `dangerClearBonus=38.73`, `placementTicks=-15.27`, `finishLineBonus=30.32`, and `nearTargetRows=9` (all `beam_width` 16–96 converge identically on these trajectories; `64` kept for margin).
  - **Measured Results (honest cap vs uncapped):**
    - **seed 42:** `38/40 @ 1,100t` (`tick_cap`, `playing: true`) — uncapped finish **`40L @ 1,102t / 123p`** (**-9 ticks / -3 pieces** vs `1150t`, 2 ticks over the strict 1,100t cap).
    - **seed 99:** `32/40 @ 1,100t` (`tick_cap`, `playing: true`) — uncapped finish **`40L @ 1,227t / 123p`** (**fixes `1150t`'s `top_out @ 848t`**; zero top-outs across both canonical seeds).
    - **Strict 1,100t pass rate:** `0/2` (`solved=false` honestly recorded on both seeds).
    - **Note:** A diagnostic single-seed configuration (`dangerH=15, cliffHeight=15, maxHeightPenaltyStart=12`) cleared seed 42 in `1,085t` but topped out on seed 99 (`26L @ 1,038t`), so it was rejected in favor of the dual-clear unified vector above.

## Determinism Contract

- Reuses `createTetrisEnv({ seed })` from `harness/adapters/ext_js_tetris/adapter.js` read-only.
- Each run executes unmodified upstream `stats.js` and inline `<script>` from `index.html` inside a fresh Node.js `vm` context with Mulberry32 PRNG and virtualized 60 Hz clock (`dt = 1/60`s from epoch `1700000000000`).
- Action tokens: `"U"` (rotate), `"R"` (right), `"D"` (soft drop 1 row), `"L"` (left), `"N"` (no input).
- Double-run verification: every run's full action sequence is replayed on a fresh `vm` instance and verified for exact SHA-256 hash match.
