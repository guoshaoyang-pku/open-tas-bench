# kz04px/Baislicka (ext_c_chess_baislicka)

- **Upstream**: https://github.com/kz04px/Baislicka
- **License**: MIT
- **Pinned commit**: `2dae4e5bc3845303ece38c98f5f5e4d13a05fd19` (`2dae4e5bc384`)
- **Local source reuse**: `/tmp/open-tas-ext-batch10/Baislicka`
- **Runtime**: Native C UCI chess engine (`clang -O2 -Isrc -DNDEBUG ... -pthread`), unmodified upstream source compiled directly to `harness/adapters/ext_c_chess_baislicka/bin/baislicka`.

## Build Command
```bash
mkdir -p harness/adapters/ext_c_chess_baislicka/bin
cd /tmp/open-tas-ext-batch10/Baislicka
clang -O2 -Isrc -DNDEBUG \
  src/main.c src/uci.c \
  src/chess/attack.c src/chess/bitboards.c src/chess/board.c src/chess/display.c \
  src/chess/move.c src/chess/movegen.c src/chess/perft.c src/chess/zobrist.c \
  src/search/hashtable.c src/search/pv.c src/search/qsearch.c \
  src/search/search-root.c src/search/search.c \
  src/eval/eval.c src/eval/king_safety.c src/eval/mobility.c \
  -pthread -o "$OLDPWD/harness/adapters/ext_c_chess_baislicka/bin/baislicka"
```

## Benchmark Suite (`hard-tactical-endgame-v1`, 6 FENs)
Fixed-depth UCI evaluation (`Hash=32`, fresh subprocess per position, `time`/`nps` stripped before SHA-256 verification):
1. `wac018_q_sac_m4`: `r4r1k/1R1R2p1/7p/8/8/3Q1Ppq/P7/6K1 w - - 0 1` — target `d3h7` (WAC.018 queen sacrifice, mate in 4)
2. `discovered_mate_m3`: `r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1` — target `f6a6` / `f6g6` (discovered check, mate in 3)
3. `qh8_sac_m3`: `r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 0` — target `c3h8` (queen sacrifice, mate in 3)
4. `qd1_sac_m3`: `1k1r4/pp1b1R2/3q2pp/4p3/2B5/4Q3/PPP2B2/2K5 b - - 0 1` — target `d6d1` (queen sacrifice double-check, mate in 3)
5. `reti_1921_endgame`: `7K/8/k1P5/7p/8/8/8/8 w - - 0 1` — target `h8g7` (Réti 1921 diagonal king-chase drawing study)
6. `wac002_hard_rook_sac`: `8/7p/5k2/5p2/p1p2P2/Pr1pPK2/1P1R3P/8 b - - 0 1` — target `b3b2` (WAC.002 rook sacrifice; missed even at depth 5–6)

## Verify
```bash
python3 harness/adapters/ext_c_chess_baislicka/run_and_verify.py
python3 scripts/validate_submission.py
```
