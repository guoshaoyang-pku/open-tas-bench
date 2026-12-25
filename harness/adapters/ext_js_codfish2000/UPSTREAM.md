# deluf/codfish-2000 (ext_js_codfish2000)

- **Upstream**: https://github.com/deluf/codfish-2000
- **License**: MIT
- **Pinned commit**: `fe22a1d3bffd900744bc24a3c9a1327b58a96320` (`fe22a1d3bffd`)
- **Local source reuse**: `/tmp/open-tas-ext-batch15/codfish-2000`
- **Runtime**: Unmodified vanilla JavaScript engine (`js/game.js`, `js/move_generation.js`, `js/engine.js`) loaded in a clean Node.js `vm` context via `harness/adapters/ext_js_codfish2000/adapter.js`.

## Actual Engine Architecture (from source audit)
- **Board representation**: 120-square mailbox (`FIRST_GOOD_SQUARE = 21`, `LAST_GOOD_SQUARE = 98`), bitwise-encoded moves (`[move, carry]`).
- **Search**: Fixed-depth `miniMax(depth, alpha, beta)` with alpha-beta pruning. No quiescence search, no transposition table, and `legal_moves.sort(shallowMoveOrdering)` is commented out in `js/engine.js`.
- **Evaluation**: `staticEvaluation()` uses three material-based phases:
  - Opening (`total material >= 70`): `EARLY_GAME_SCORES` piece-square tables + development/castling malus.
  - Middlegame (`45 < total material < 70`): material balance + pawn pressure.
  - Endgame (`total material <= 45`): `CORNER_MALUS` + king step distance + material + pawn pressure.
  - Note: Does not implement PeSTO tapered MG/EG tables in the pinned commit `fe22a1d3bffd`; uses the author's custom `EARLY_GAME_SCORES` and `CORNER_MALUS`.
- **Determinism strategy**:
  - Opening book disabled (`GAME.is_in_book_theory = false; OPENING_BOOK = undefined;`).
  - Minimal browser stubs only (`window.alert` throws on invalid FEN; `getKeyByValue` copied from `js/gui.js`).
  - `miniMax` is wrapped at the VM global scope for exact deterministic node counting without modifying upstream files.
  - Fresh Node subprocess spawned per `(FEN, depth)` with `PER_FEN_TIMEOUT_S = 15`.
  - Timing fields (`elapsed_ms`, `wall_ms`) are stripped before canonical JSON double-run SHA-256 verification.
  - Terminal `Infinity` / `-Infinity` scores are serialized as `score_type: "mate"`, `score_value: 1` / `-1` (White's perspective).

## Benchmark Results (`hard-tactical-endgame-v1`, 10 FENs)

| Depth | Solved | Timeouts | Nodes | Wall Time (ms) | Double-Run SHA-256 |
| --- | --- | --- | --- | --- | --- |
| 1 | 2/10 | 0 | 329 | 505.8 | `sha256:729b599901c38c96a856b9dd4494ac34ebaac230ce51e71188e8f53d76c99ec3` |
| 2 | 0/10 | 0 | 4,017 | 544.7 | `sha256:5efcdf1bb3978e29ecec91151a4ccc39a74b1524f9cde3d63edcf44473868f35` |
| 3 | 0/10 | 0 | 65,030 | 1,026.5 | `sha256:aa374f245f090d6b48ae3e66b85a9bbb0e57f9e18cf896fe16935f8e2a77909d` |
| 4 | 3/10 | 0 | 519,833 | 4,526.6 | `sha256:8de1a7cd0abe68866f137162fafad43a376b984bfb4a46f2c29bee1ab6fdc6df` |

- At depth 1, `codfish-2000` hits `qh8_sac_m3` (`c3h8`) and `reti_1921_endgame` (`h8g7`) heuristically.
- At depths 2–3, it drops to `0/10` due to horizon/non-quiescence effects.
- At depth 4 (4 plies), it finds forced mates in 2 on `wac001_qg6` (`g3g6`, 69,398 nodes), `wac004_qxh7` (`h6h7`, 549 nodes), and `bk05_qc4` (`c6c4`, 39,565 nodes), while missing the deeper mate-in-3/4 and endgame positions.

## Re-run & Verify
```bash
python3 harness/adapters/ext_js_codfish2000/run_and_verify.py
python3 scripts/validate_submission.py
```
