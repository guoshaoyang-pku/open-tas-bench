# sen-ltd/gomoku-ai Fork Agent (`ext_js_gomoku_ai_fork`)

- **Upstream**: https://github.com/sen-ltd/gomoku-ai
- **License**: MIT
- **Pinned commit**: `e24995dad2f010a4420190433171907cb1099bd0` (`e24995dad2f0`)
- **Local source reuse**: `/tmp/open-tas-ext-batch16/gomoku-ai` (`src/gomoku.js` read-only; `src/ai.js` imported read-only solely as the `gomoku_ai_medium_d2` head-to-head baseline opponent)
- **Ruleset**: Freestyle Gomoku (15x15 board, `>= 5` consecutive stones wins).
- **Agent ID**: `gomoku_ai_fork_ts_ab`

## Architecture
- **Exact Line Threat Analyzer (`analyzeLineAt`)**: Evaluates 11-cell windows across all 4 axes using exact winning-square counting (`five`, `openFour`, `closedFour` including gapped fours `X.XXX`/`XX.XX`/`XXX.X`, `openThree` including gapped open threes `.X.XX.`/`.XX.X.`, `closedThree`, `openTwo`).
- **Threat-Space Fork Detector (`pickImmediateTactical`)**: Deterministic priority layer for win-in-1, block win-in-1, open-four/double-four, four-three fork, block opponent open-four/double-four, block opponent four-three trap, double-open-three fork, and block opponent double-open-three.
- **Alpha-Beta Search (`alphaBetaFork`, depth 3)**: Threat-ordered top-K beam (`K=12` root, `10` at depth >= 2, `8` at leaf ply) with fast 5-cell sliding-window board evaluation (`evaluateBoardFast`) covering consecutive and gapped patterns, plus immediate-win/forced-block narrowing at interior nodes.
- **Determinism**: Zero randomness; candidates are canonically sorted by `(r, c)` before scoring and tie-breaking.

## Benchmark Suites
1. **`hard-tactical-v1`**: Identical 10 Freestyle Gomoku tactical puzzles as `ext_js_gomoku_ai`, comparing `gomoku_ai_fork_ts_ab` vs upstream `gomoku_ai_medium_d2`.
2. **`match-fork-vs-medium-black-v1`**: `gomoku_ai_fork_ts_ab` (Black) vs `gomoku_ai_medium_d2` (White).
3. **`match-fork-vs-medium-white-v1`**: `gomoku_ai_medium_d2` (Black) vs `gomoku_ai_fork_ts_ab` (White).
4. **`match-fork-vs-greedy-black-v1`**: `gomoku_ai_fork_ts_ab` (Black) vs `greedy_threat` (White).
5. **`match-fork-vs-greedy-white-v1`**: `greedy_threat` (Black) vs `gomoku_ai_fork_ts_ab` (White).
6. **`match-fork-selfplay-v1`**: `gomoku_ai_fork_ts_ab` (Black) vs `gomoku_ai_fork_ts_ab` (White).

## Verify
```bash
python3 harness/adapters/ext_js_gomoku_ai_fork/run_and_verify.py
python3 scripts/validate_submission.py
```
