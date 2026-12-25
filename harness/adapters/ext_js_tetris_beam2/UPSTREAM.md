# `ext_js_tetris_beam2` — 2-Ply Lookahead Beam Solver (`sprint-40l-1800t`)

- **Upstream Repository:** https://github.com/jakesgordon/javascript-tetris
- **Pinned Commit SHA:** `e5c0c42f7dac0f3514a55eff656c6e22e95d68ed`
- **License:** MIT License (verified in upstream `LICENSE`)
- **Reused Adapter (read-only):** `harness/adapters/ext_js_tetris/adapter.js`
- **Local Checkout Reused (read-only):** `/tmp/open-tas-ext-batch3/javascript-tetris`

## Task & Target

- **Level ID:** `sprint-40l-1800t`
- **Clear Condition:** Clear **>= 40 lines** within **1,800 ticks (30.0s @ 60 Hz)** with **zero top-out** (`rows_cleared >= 40 && playing === true && tick <= 1800`).
- **Comparison Baseline (`ext_js_tetris_hard`):**
  - `pierre_dellacherie_1ply`: seed `42` -> 33 rows / 86 pieces / 1,800 ticks (`solved: false`); seed `99` -> 32 rows / 87 pieces / 1,800 ticks (`solved: false`).

## Solver Method (`beam2_lookahead`)

- Uses both `current` and the upcoming `next` preview piece in a deterministic 2-ply lookahead search with beam width `12`.
- Simulates exact upstream `update(dt)` tick timing (`handle(action)` before gravity `dt += 1/60; if (dt > step) { dt -= step; drop(); }`) for each legal `(targetDir, targetX)` placement plan, including gravity overlap with rotation/horizontal inputs and soft-drop locking.
- Evaluates resulting boards with a linear heuristic combining cleared lines (with an endgame boost within 8 rows of target), aggregate height, holes, column bumpiness, row/column transitions, well sums, a quadratic max-height penalty above row 14, and exact placement ticks (`placementTicks: -4.0`).
- Because `javascript-tetris` has no hard drop, keeping the active stack elevated within a safe ceiling (avoiding top-out) substantially reduces soft-drop travel time per piece.

## Determinism Contract

- Reuses `createTetrisEnv({ seed })` from `harness/adapters/ext_js_tetris/adapter.js` read-only.
- Runs unmodified upstream `stats.js` and inline `<script>` from `index.html` inside a fresh Node.js `vm` context per run.
- PRNG: Mulberry32 (`seed=42`, `seed=99`); virtual clock `dt = 1/60`s from epoch `1700000000000`.
- Double-run verification: every replay's full action sequence is re-executed on a fresh `vm` instance and verified for exact SHA-256 hash match.

## Verified Results

| Seed | Solved | Rows | Pieces | Avg Ticks/Piece | Score | Tick (Cap: 1800) | Time @ 60 Hz | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `42` | `true` | 40 | 116 | 13.29 | 5,260 | 1,542 | 25.70s | `sha256:303c552c94095651e5a2bbb59a0002c44d96e733605de9e8223991bf49fa1a95` |
| `99` | `true` | 40 | 107 | 14.76 | 5,070 | 1,579 | 26.32s | `sha256:71f7a7ded4dd4d8e60d3dee9d3c757a24311a293f4cc34ea5c48f80ccf38977d` |
