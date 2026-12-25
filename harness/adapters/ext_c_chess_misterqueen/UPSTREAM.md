# fogleman/MisterQueen (ext_c_chess_misterqueen)

- **Upstream**: https://github.com/fogleman/MisterQueen
- **License**: MIT
- **Pinned commit**: `24c402a8cb31c1dfa432c54d60a3b541f1472096` (`24c402a8cb31`)
- **Local source reuse**: `/tmp/open-tas-ext-batch10/MisterQueen`
- **Runtime**: Unmodified native C99 chess engine (`make -j4`, `clang/gcc -std=c99 -Wall -O3 -D NDEBUG -lpthread`), binary copied to `harness/adapters/ext_c_chess_misterqueen/bin/misterqueen` (Mach-O 64-bit arm64).

## Engine Behavior & Determinism Strategy
- MisterQueen exposes a UCI loop (`src/uci.c`) with bitboards/magic bitboards, Zobrist transposition tables, null-move pruning, aspiration windows, iterative deepening, and quiescence search.
- `main.c` calls `prng_seed(time(NULL))`, which only affects the FICS opening book (`src/book.c`).
- Sending `go infinite` sets `search.duration = 0` and **`search.use_book = 0`** in `src/uci.c:handle_go()`, bypassing the opening book and disabling the timer thread in `src/search.c:do_search()`.
- Each benchmark spawns a fresh engine process with an empty transposition table, reads unbuffered `info depth <d> score cp <cp> nodes <n> time <ms> pv <moves>` lines until `depth == depth_cap` or forced mate (`|score_cp| >= 90000`), then sends `stop` / `quit`.
- Before double-run SHA-256 verification, volatile `time` and `nps` fields are stripped from all UCI `info` lines; the canonical hash covers the FEN, depth cap, stripped search transcript, PV, score, nodes, and best move.

## Benchmark Suite (12 Out-of-Book Runs)
All positions are strictly out-of-book tactical, mate-in-N, or rook endgame FENs — with shallow-vs-deep pairs showing exact depth-cap flips and too-deep caps recorded honestly as `solved: false`:
- `wac001` (`2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1`, expected `g3g6`): `d=5` misses (`f6e8`, `solved: false`), `d=6` finds forced mate (`g3g6`, `cp=99997`, `solved: true`).
- `wac004` (`r1bq2rk/pp3pbp/2p1p1pQ/7P/3P4/2PB1N2/PP3PPR/2KR4 w - - 0 1`, expected `h6h7`): `d=3` misses (`h6e3`, `solved: false`), `d=4` finds forced mate (`h6h7`, `cp=99997`, `solved: true`).
- `wac005` (`r1b1kb1r/pppp1ppp/5q2/4n3/3KP3/2N3PN/PPP4P/R1BQ1B1R b kq - 0 1`, expected `f8c5`): `d=5` misses (`e5f3`, `solved: false`), `d=6` finds forced mate (`f8c5`, `cp=99995`, `solved: true`).
- `bk05` (`5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1`, expected `c6c4`): `d=3` misses (`c6d6`, `solved: false`), `d=4` finds forced mate (`c6c4`, `cp=99997`, `solved: true`).
- `morphy_opera_m2` (`1n2kb1r/p4ppp/4q3/4p1B1/4P3/8/PPP2PPP/2KR4 w k - 0 16`, expected `d1d8`): `d=2` finds forced mate (`d1d8`, `cp=99999`, `solved: true`).
- `kiwipete` (`r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1`): `d=6` completes deep tactical search (`e2a6`, `cp=95`, `523,315` nodes, `solved: true`).
- `wac002` (`8/7p/5k2/5p2/p1p2P2/Pr1pPK2/1P1R3P/8 b - - 0 1`, expected `b3b2`): too deep for `d=9` cap (`f6g7`, `cp=50`, `solved: false`).
- `lucena_endgame` (`1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1`, expected `c1c4`): too deep for `d=10` cap (`c1c8`, `cp=115`, `solved: false`).

## Build & Verify
```bash
cd /tmp/open-tas-ext-batch10/MisterQueen && make -j4
cp bin/release/main ~/Desktop/workdir/open-tas-bench/harness/adapters/ext_c_chess_misterqueen/bin/misterqueen
python3 harness/adapters/ext_c_chess_misterqueen/run_and_verify.py
python3 scripts/validate_submission.py
```
