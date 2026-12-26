# Upstream Provenance: `ext_js_thomasschuetz_yahtzee`

- **Repository**: https://github.com/ThomasSchuetz/Yahtzee
- **Commit SHA**: `79c0ac29940e0095431ea667de6b282846fbd5b6` (`79c0ac29940e`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`, Copyright (c) 2020 Thomas Schütz)
- **Runtime**: Node.js v22 ESM loading unmodified upstream `src/evaluateDice.js`, `src/individualGame.js`, and `src/turn.js` inside a deterministic `node:vm` context with seeded Mulberry32 `Math.random`.
- **Batch**: Batch 69 `PASS_CORE`

## Adapter Design

- **Game**: 13-category Yahtzee played directly through upstream `Turn` (`throwTheDice`, `showDice`), scored with upstream `ScoreOfThrow` (`getSpecificScore`), and tracked by upstream `individualGame` (`saveScore`, `getBonus`, `getTotalPoints`). Upper bonus is 35 points when upper section total is ≥ 63.
- **Scenarios (`scenarios.mjs`)**: 8 deterministic PRNG dice-stream seeds (`seed_01`–`seed_08`).
- **Agents (`solver.mjs`)**:
  - `baseline`: Greedy immediate-score heuristic (holds most frequent face value on rolls 1 and 2; assigns the open category with the highest immediate score).
  - `tas_solver`: Exact 2-reroll expected-value (EV) hold-and-category solver over all 252 distinct sorted 5-dice hands and all 32 hold masks (multinomial reroll weights), with upper-bonus-aware future category value estimation.
- **Metric**: Final Yahtzee total score (`higher_is_better: true`); `solved` is `true` when `total_score >= 200`.
- **Verification**: Each seed × agent pair is executed twice independently on `pro5kvrdma2` (`nice -n 10`, CPU-only, Node v22.24.0). Replays are marked `verified_double_run: true` only when `actions_sha256`, `state_sha256`, and `determinism_hash` match bit-for-bit across both runs.
