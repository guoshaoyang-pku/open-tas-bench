# namanthanki/chal (ext_c_chess_chal)

- **Upstream**: https://github.com/namanthanki/chal
- **License**: MIT
- **Pinned commit**: `dcf634b00a8dfd9baea1495fa04d679117a98bdc` (`dcf634b00a8d`)
- **Local source reuse**: `/tmp/open-tas-ext-batch12/chal`
- **Runtime**: Unmodified single-file NNUE UCI native C chess engine (`src/chal.c` + embedded `src/net.h`), compiled directly to `harness/adapters/ext_c_chess_chal/bin/chal` (Mach-O 64-bit arm64).
- **Engine ID**: `Chal 2.0.0` by Naman Thanki
- **Measured throughput**: `Perft(4) = 197281 nodes in 0.003s (70.28 MNPS)` (stdin UCI `perft 4`)

## Build Command
```bash
mkdir -p harness/adapters/ext_c_chess_chal/bin
cd /tmp/open-tas-ext-batch12/chal
clang -O2 -std=c11 src/chal.c -lm \
  -o "$HOME/Desktop/workdir/open-tas-bench/harness/adapters/ext_c_chess_chal/bin/chal"
```

## Engine Behavior & Determinism Strategy
- **Embedded NNUE**: `src/net.h` is compiled into the binary; no external `net.nnue` runtime path is required.
- **No opening book**: UCI exposes only `Hash` (`default 16 min 1 max 1024`).
- **Deterministic fresh subprocess**: Each FEN spawns a fresh process with `setoption name Hash value 32`, waits for `readyok`, sends `position fen ...` + `go depth D`, reads until `bestmove`, then sends `quit`.
- **Timing strip before SHA-256**: `time <n>` and `nps <n>` tokens are stripped from all `info ` lines before canonical JSON double-run SHA-256 verification.

## Benchmark Suite (`hard-tactical-endgame-v1`, 10 FENs)
Fixed-depth UCI evaluation across depths `[2, 4, 5, 6]`:
1. `wac018_q_sac_m4`: `r4r1k/1R1R2p1/7p/8/8/3Q1Ppq/P7/6K1 w - - 0 1` — target `d3h7`
2. `discovered_mate_m3`: `r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0 1` — target `f6a6` / `f6g6`
3. `qh8_sac_m3`: `r1b3kr/ppp1Bp1p/1b6/n2P4/2p3q1/2Q2N2/P4PPP/RN2R1K1 w - - 1 0` — target `c3h8`
4. `qd1_sac_m3`: `1k1r4/pp1b1R2/3q2pp/4p3/2B5/4Q3/PPP2B2/2K5 b - - 0 1` — target `d6d1`
5. `wac001_qg6`: `2rr3k/pp3pp1/1nnqbN1p/3pN3/2pP4/2P3Q1/PPB4P/R4RK1 w - - 0 1` — target `g3g6`
6. `wac004_qxh7`: `r1bq2rk/pp3pbp/2p1p1pQ/7P/3P4/2PB1N2/PP3PPR/2KR4 w - - 0 1` — target `h6h7`
7. `bk05_qc4`: `5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1` — target `c6c4`
8. `reti_1921_endgame`: `7K/8/k1P5/7p/8/8/8/8 w - - 0 1` — target `h8g7`
9. `wac002_hard_rook_sac`: `8/7p/5k2/5p2/p1p2P2/Pr1pPK2/1P1R3P/8 b - - 0 1` — target `b3b2`
10. `lucena_endgame`: `1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1` — target `c1c4`

## Verify
```bash
python3 harness/adapters/ext_c_chess_chal/run_and_verify.py
python3 scripts/validate_submission.py
```
