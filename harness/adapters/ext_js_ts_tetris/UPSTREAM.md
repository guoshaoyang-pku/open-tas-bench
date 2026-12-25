# Upstream: `Chienwei82/ts-tetris`

- **Repository**: `https://github.com/Chienwei82/ts-tetris`
- **Commit SHA**: `8b74d58eaed3c40bf4db156835e241ecbf83796f`
- **Version**: `1.0.0`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Chienwei82)
- **Batch**: Batch 45 candidate (`Chienwei82__ts-tetris`)
- **Core bundle**: `core/` (unmodified upstream `src/game/*.ts` excluding browser-only `inputBuffer.ts`, stripped to zero-dep ESM `.mjs` via Node.js v22.24.0 `module.stripTypeScriptTypes`, with relative `.js` imports rewritten to `.mjs`).

## Engine & Determinism

- **Mode**: `classic` (10×20 visible board + 2 hidden spawn buffer rows = 22 total rows, row 0 = bottom).
- **RNG**: `opts.rng = mulberry32(seed >>> 0)` injected directly into `new TetrisEngine({ rng, mode: 'classic', seed })`. Upstream 7-bag shuffled randomizer (`shuffledBag`) calls `this.rng()` exclusively — zero `Math.random()`, `Date.now()`, DOM, or Three.js dependencies touched in Classic mode.
- **Rules**: Full SRS rotation & wall kicks (`JLSTZ_KICKS`, `I_KICKS`), Hold piece (`hold()`), 5-piece preview (`peekNext`), T-Spin Mini/Full classification (`classifyTSpin`), Back-to-Back 1.5× multiplier, level-scaled Combo bonuses, Perfect Clear bonuses, and level progression every 10 lines (capped at `MAX_LEVEL = 20`).

## Action Vocabulary

- `tick_rate_hz`: `60`
- Tokens: `L` (`move(-1)`), `R` (`move(1)`), `W` (`rotate(1)` CW), `C` (`rotate(-1)` CCW), `D` (`moveDown()`), `H` (`hardDrop()`), `K` (`hold()`), `T` (`update(1/60)`).
- Level: `classic_300p` (300-piece horizon, `startLevel = 1`).
- Outcomes recorded honestly as `death` (`phase === 'gameover'`) or `piece_cap` (`stats.pieces >= 300`).
- Double-run verified on seeds `42`, `99`, and `1337` for both `baseline_greedy_1ply` and `tas_beam14_well_b2b` (matching `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, and `frames_or_moves`).
