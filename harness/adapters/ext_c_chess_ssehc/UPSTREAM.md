# SMANahian/ssehC (ext_c_chess_ssehc)

- **Upstream**: https://github.com/SMANahian/ssehC
- **License**: MIT
- **Pinned commit**: `4576dd02ab2c34cf8db61ea73c147e8baaff2a37` (`4576dd02ab2c`)
- **Local source reuse**: `/tmp/open-tas-ext-batch11/ssehC`
- **Runtime**: Unmodified native C UCI chess engine (`clang -O2 ...`), compiled directly to `harness/adapters/ext_c_chess_ssehc/bin/ssehc` (Mach-O 64-bit arm64).

## Build Command
```bash
mkdir -p harness/adapters/ext_c_chess_ssehc/bin
cd /tmp/open-tas-ext-batch11/ssehC
clang -O2 \
  src/sseh.c src/init.c src/bitboard.c src/hashkey.c src/board.c src/data.c \
  src/attack.c src/io.c src/genmove.c src/validate.c src/makemove.c src/perft.c \
  src/misc.c src/search.c src/pvtable.c src/evaluate.c src/uci.c src/xboard.c \
  src/polybook.c src/polykeys.c \
  -o "$HOME/Desktop/workdir/open-tas-bench/harness/adapters/ext_c_chess_ssehc/bin/ssehc" \
  -Wno-unused-result -Wno-unused-variable -Wno-unused-parameter -Wno-unused-function \
  -Wno-unused-but-set-variable -Wno-unused-value -Wno-unused-label -Wno-unused-local-typedefs
```

## Engine Behavior & Determinism Strategy
- **Opening book disabled**: Always sends `setoption name Book value false` before `isready`.
- **Wait for `bestmove` before `quit`**: Per Batch 11 finding, the adapter reads stdout until `bestmove` is emitted before sending `quit`, ensuring clean exit and complete PV capture.
- **Deterministic fresh subprocess**: Each FEN spawns a fresh process with `Hash=32` MB (`setoption name Hash value 32`).
- **Timing strip before SHA-256**: `ParseGo` prints a volatile `time:... start:... stop:...` line that is excluded, and `time`/`nps` tokens are stripped from all `info ` lines before canonical JSON double-run SHA-256 verification.

## Benchmark Suite (`hard-tactical-endgame-v1`, 10 FENs)
Fixed-depth UCI evaluation across depths `[2, 3, 4, 5, 6]`:
1. `wac018_q_sac_m4`: `r4r1k/1R1R2p1/7p/8/8/3Q1Ppq/P7/6K1 w - - 0 1` — target `d3h7` (flips d4 -> d5)
2. `discovered_mate_m3`: `r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1` — target `f6a6` / `f6g6` (flips d3 -> d4)
3. `qh8_sac_m3`: `r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 0` — target `c3h8` (flips d3 -> d4)
4. `qd1_sac_m3`: `1k1r4/pp1b1R2/3q2pp/4p3/2B5/4Q3/PPP2B2/2K5 b - - 0 1` — target `d6d1` (flips d3 -> d4)
5. `wac001_qg6`: `2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1` — target `g3g6` (flips d3 -> d4)
6. `wac004_qxh7`: `r1bq2rk/pp3pbp/2p1p1pQ/7P/3P4/2PB1N2/PP3PPR/2KR4 w - - 0 1` — target `h6h7` (flips d2 -> d3)
7. `bk05_qc4`: `5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1` — target `c6c4` (flips d2 -> d3)
8. `reti_1921_endgame`: `7K/8/k1P5/7p/8/8/8/8 w - - 0 1` — target `h8g7` (solved d2+)
9. `wac002_hard_rook_sac`: `8/7p/5k2/5p2/p1p2P2/Pr1pPK2/1P1R3P/8 b - - 0 1` — target `b3b2` (honestly unsolved through d6)
10. `lucena_endgame`: `1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1` — target `c1c4` (honestly unsolved through d6)

## Verify
```bash
python3 harness/adapters/ext_c_chess_ssehc/run_and_verify.py
python3 scripts/validate_submission.py
```
