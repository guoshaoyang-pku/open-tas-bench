# Upstream Metadata: `lhttjdr/xiangqi`

- **Repository**: https://github.com/lhttjdr/xiangqi
- **Commit**: `273ebe7505119aedbc4815cb64a53c6b31b5af1a`
- **License**: MIT (`LICENSE`, Copyright (c) 2014 lhttjdr, copied verbatim to `LICENSE.upstream`)
- **Language**: TypeScript (zero runtime npm dependencies; webpack 3 / TS 2.7 dev toolchain)
- **Batch 50 status**: `PASS_WITH_SHIM`
- **Adapter ID**: `ext_js_xiangqi`
- **Static scan (`src/AI/` & `src/common/`)**: 0 DOM references, 1 `Math.random()` (`src/AI/TranspositionTable.ts:35`), 0 timers/RAF; 9 DOM hits strictly confined to `src/UI/` (excluded).

## Headless Deterministic Shim Notes

`engine.mjs` is a zero-dependency headless ESM port of upstream `src/common/` (`define`, `Point`, `Piece`, `Move`, `BoardBase`, `Board`, `Rule`, `tools`) and `src/AI/` (`Evaluator`, `Evaluators/SimpleEvaluator`, `HistoryHeuristic`, `TranspositionTable`, `MoveGenerator`, `MoveGenerators/SimpleMoveGenerator`, `SearchEngine`, `SearchEngines/AlphaBeta`, `SearchEngines/PVS`, `SearchEngines/NegaScout_TT_HH`).

Four upstream issues discovered during inspection are addressed cleanly in the shim without modifying the upstream repository:

1. **Non-deterministic Zobrist init (`src/AI/TranspositionTable.ts:35`)**: Replaces `Math.random()` with a seeded `mulberry32(rng_seed)` PRNG so Zobrist tables are 100% deterministic across runs.
2. **Incomplete incremental Zobrist hash (`src/AI/TranspositionTable.ts:96-132`)**: Upstream `hashMove()` / `hashUndoMove()` XORs the moved piece at `move.from` and captured piece at `move.to`, omitting the moved piece at `move.to` (and side-to-move key). The shim XORs both `from` and `to` for the moved piece plus captured `target` at `move.to`.
3. **Missing beta cutoff `break` (`src/AI/SearchEngines/NegaScout_TT_HH.ts:90`)**: Upstream sets `entryType = ENTRYTYPE.LowerBound;` inside `if (alpha > beta)` without breaking out of the move loop. The shim breaks on `alpha >= beta`.
4. **Pawn PST indexing (`src/AI/Evaluators/SimpleEvaluator.ts:61`)**: Upstream indexes a 10x9 table as `value[pos.x][pos.y]` (and `value[pos.x][SIZE.ranks - pos.y]`), which evaluates to `undefined`/`NaN` for pawns on rank 0 or rank 9. The shim indexes safely as `value[y][x]` clamped to `[0, 9]`.

Wall-clock timing inside upstream `searchAGoodMove` is decoupled from search decisions (fixed-depth search only; `console.log` spam omitted). The harness also adds canonical UCI coordinate strings (`a0`–`i9`, top rank `0` = Black back rank, bottom rank `9` = Red back rank), 3-fold repetition draw tracking, and a 60-ply no-capture draw check matching upstream `Rule.quickTestStatus()`.
