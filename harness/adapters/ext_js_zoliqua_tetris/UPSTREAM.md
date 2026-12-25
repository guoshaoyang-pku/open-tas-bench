# ZoliQua/Tetris-Game Adapter (`ext_js_zoliqua_tetris`)

- **Repository**: https://github.com/ZoliQua/Tetris-Game
- **Commit SHA**: `9c580d43ecf4c98ba562efa168f7346437f6dfef`
- **Version**: `1.3.3`
- **License**: MIT (`LICENSE`, author Zoltán Dul)
- **Language / Engine**: TypeScript (pure headless `src/logic/`, zero DOM/React/clock dependencies)
- **Upstream Smoke (Batch 46)**: `PASS_CORE` — 7 test files / 82 tests passed

## Deterministic Seeding (Zero Rule Changes)

Upstream `src/logic/*.ts` files are unmodified. A Mulberry32 PRNG (`makeMulberry32(seed)`) is passed directly into the upstream injectable `rng: Rng` parameter of `advanceGame()`. Relative imports in a build-time copy receive `.ts` extensions so Node.js `v22.24.0` executes the upstream TypeScript logic directly with zero transpilation or npm install.

No wall-clock timers (`useGameLoop`, `Date.now`, `tick`) are invoked; every move is executed via canonical `advanceGame()` actions: `H` (hold), `L`/`R` (move), `CW`/`CCW` (SRS rotate with wall kicks), and `HD` (hard drop).

## Upstream Mechanics Preserved

- 10×20 visible playfield + 2 hidden rows (`COLS=10`, `VISIBLE_ROWS=20`, `HIDDEN_ROWS=2`).
- SRS rotation with `JLSTZ_KICKS` and `I_KICKS` wall kicks.
- 7-bag randomizer (`shuffleBag`), 5-piece next queue (`NEXT_QUEUE_SIZE=5`), hold (`canHold`).
- Guideline line-clear scoring: `{1: 100, 2: 300, 3: 500, 4: 800} × level`, `+2` per hard-drop cell, `+1` per soft-drop cell, level up every 10 lines up to `MAX_LEVEL=15`. No T-spin bonus in upstream `src/logic/scoring.ts`.

## Benchmark (`marathon-500p-l1`)

- **Horizon**: 500 locked pieces starting at Level 1 (0 game-overs required to count as `solved: true`).
- **Seeds**: `42`, `99`, `1337`.
- **Agents**:
  - `baseline_autopilot_1ply`: upstream `src/logic/autopilot.ts` `planMove()` (Yiyuan Lee 1-ply heuristic, no hold, no lookahead, no well bonus).
  - `tas_beam_hold_well_v1`: 2-ply beam search (width 10) over the visible next queue with `hold`, preserving a clean right-edge well (column 9) for 4-line Tetrises and switching to survival mode at `maxH >= 15` or `holes >= 2`.

## Verification

All 6 runs (`baseline_autopilot_1ply` and `tas_beam_hold_well_v1` × seeds `42`, `99`, `1337`) were executed on `pro5kvrdma2` (`nice -n 10`, zero GPU, Node `v22.24.0`, `/dev/shm/zoliqua_tetris_work`) and passed:
- Double-run determinism (`determinism_hash`, `actions_sha256`, `state_sha256` identical across independent runs)
- Independent action-replay verification (`replay_verified: true`)
