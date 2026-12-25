# sen-ltd/gomoku-ai (ext_js_gomoku_ai)

- **Upstream**: https://github.com/sen-ltd/gomoku-ai
- **License**: MIT
- **Pinned commit**: `e24995dad2f010a4420190433171907cb1099bd0` (`e24995dad2f0`)
- **Local source reuse**: `/tmp/open-tas-ext-batch16/gomoku-ai` (unmodified)
- **Upstream unit tests**: `42/42` pass (`node --test tests/*.test.js`)
- **Runtime**: Node.js ESM (`v26.3.0`), importing upstream `src/gomoku.js` and `src/ai.js` directly without modifying upstream files.
- **Ruleset**: Freestyle Gomoku (15x15 board, `>= 5` consecutive stones wins).
- **Determinism note**: Upstream `easy` difficulty uses `Math.random()` and is excluded from deterministic replays. Both `medium` (depth 2 minimax + alpha-beta) and `hard` (depth 4 minimax + alpha-beta) are purely deterministic.

## Known Upstream Evaluation Characteristics
- `evaluateBoard` in `src/ai.js` scores **consecutive runs only** (`scoreLine`), without detecting gapped 4-in-a-row (`XX.XX`) or gapped 3-in-a-row (`X.XX`) threats statically; gapped-4 wins/blocks are only caught within the search horizon via `checkWin`.
- `getNearbyCells(board, 2)` is uncapped, so `medium` (depth 2) runs in ~30–120 ms/move while `hard` (depth 4) runs in ~2+ s/move on tactical boards.

## Benchmark Suites
1. **`hard-tactical-v1`**: 10 Freestyle Gomoku tactical puzzles (open-4 win, closed-4 win, horizontal gapped-4 win, diagonal gapped-4 win, block open-4, block closed-4, block diagonal gapped-4, double-open-three fork, four-three VCF attack, anti-four-three block) evaluated by `getAIMove(board, player, 'medium')` vs a deterministic `greedy_threat` baseline.
2. **`match-vs-naive-black-v1`**: Full 15x15 match (`gomoku-ai` medium Black vs `naive_adjacent` White).
3. **`match-vs-naive-white-v1`**: Full 15x15 match (`naive_adjacent` Black vs `gomoku-ai` medium White).
4. **`match-vs-greedy-black-v1`**: Full 15x15 match (`gomoku-ai` medium Black vs `greedy_threat` White).
5. **`match-vs-greedy-white-v1`**: Full 15x15 match (`greedy_threat` Black vs `gomoku-ai` medium White).
6. **`match-selfplay-medium-v1`**: Full 15x15 self-play match (`gomoku-ai` medium Black vs `gomoku-ai` medium White).

## Verify
```bash
python3 harness/adapters/ext_js_gomoku_ai/run_and_verify.py
python3 scripts/validate_submission.py
```
