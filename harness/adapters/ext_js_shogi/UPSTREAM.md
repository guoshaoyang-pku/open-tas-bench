# Upstream Metadata: `na2hiro/Shogi.js`

- **Repository**: https://github.com/na2hiro/Shogi.js
- **Commit**: `22aaeb859d8a4159d2a85d456bfe99bcbe558640`
- **License**: MIT (`LISENCE.txt` in upstream repo [sic], Copyright (c) 2014 na2hiro, copied verbatim to `LICENSE.upstream`)
- **Language**: TypeScript (zero runtime npm dependencies; webpack/jest/ts dev toolchain)
- **Batch 53 status**: `PASS_WITH_SHIM`
- **Adapter ID**: `ext_js_shogi`
- **Static scan (`src/*.ts`)**: 0 `Math.random()`, 0 DOM references (`document.`/`window.`/`localStorage`), 0 timers/RAF.

## Headless Deterministic Shim Notes

1. **Pure ESM transpilation (`vendor/*.mjs`)**: Upstream `src/Color.ts` and `src/Kind.ts` TypeScript `enum`s are rewritten to plain JS objects/arrays; `src/moveDefinitions.ts`, `src/Piece.ts`, `src/presets.ts`, `src/Serialization.ts`, and `src/shogi.ts` are stripped cleanly via Node.js v22 `node:module` `stripTypeScriptTypes(..., { mode: "strip" })` with `.mjs` relative imports so the adapter runs natively on Node v22 with zero experimental flags and zero external packages.
2. **Full Shogi legality wrapper (`engine.mjs`)**: Upstream `Shogi.getMovesFrom()` and `Shogi.getDropsBy()` intentionally omit self-check (`王手放置`) and pawn-drop checkmate (`打ち歩詰め` / `uchifuzume`). `engine.mjs` wraps the upstream `Shogi` instance with fast attack detection (`isSquareAttacked`), king-safety filtering, promotion option enumeration (plus mandatory dead-end auto-promotion), and `uchifuzume` filtering, and formats canonical USI action strings (`7g7f`, `8h2b+`, `G*5b`).
3. **Deterministic search & evaluation (`engine.mjs`, `solver.mjs`)**: Adds a `mulberry32`-seeded 64-bit BigInt Zobrist hash over board squares, hand piece counts, and side to move (supporting both the transposition table and 4-fold `sennichite` repetition draw detection), integer material + hand-piece + positional evaluation, and deterministic tie-breaking by canonical USI string.
