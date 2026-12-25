# fogleman/MisterQueen (ext_c_misterqueen)

- **Upstream**: https://github.com/fogleman/MisterQueen
- **License**: MIT
- **Pinned commit**: `24c402a8cb31c1dfa432c54d60a3b541f1472096` (`24c402a8cb31`)
- **Local source**: `/tmp/open-tas-ext-batch10/MisterQueen`
- **Binary**: `harness/adapters/ext_c_misterqueen/bin/misterqueen` (Mach-O 64-bit executable `arm64`, 228,296 bytes)
- **Build command**: `make clean && make -j4` (1 benign upstream warning: `src/move.c:162` `-Wunused-but-set-variable`)

## Determinism & Book-Disable Strategy (`OwnBook=false` Equivalent)
- MisterQueen's `src/uci.c` does **not** parse UCI `setoption` commands (such as `setoption name OwnBook value false`) or `go depth <N>`.
- Instead, `handle_go()` in `src/uci.c` handles `go infinite` by setting `search.duration = 0` and **`search.use_book = 0`**, completely disabling the FICS opening book (the only consumer of `prng_seed(time(NULL))`) and disabling the wall-clock timer thread in `src/search.c`.
- Each FEN runs in a fresh subprocess with an empty transposition table and unbuffered stdout (`setbuf(stdout, NULL)`).
- The driver sends `uci`, `isready`, `position fen <FEN>`, and `go infinite`, reads `info depth <d> score cp <cp> nodes <n> ... pv <moves>` lines until `depth >= depth_cap` or forced mate (`|score_cp| >= 90000`), then sends `stop` / `quit`.
- Before computing double-run SHA-256 digests, volatile `time` and `nps` fields are stripped from all UCI `info` lines.

## Benchmark Suite
- **Level ID**: `canonical-10-tactical-endgame-v1` (10 canonical tactical/endgame FENs including `wac002_hard_rook_sac` and `lucena_endgame`).
- **Depths**: `4`, `6`, `8`, `10` (deterministic depth cap on `info depth` output).
- **Per-FEN timeout**: `15.0s` (honest timeout reporting if a depth cap exceeds the wall-clock budget).
- **Outputs**:
  - `harness/adapters/ext_c_misterqueen/summary.json`
  - `submissions/runs/ext_c_misterqueen_depth{4,6,8,10}_seed42.json`

## Build & Verify
```bash
cd /tmp/open-tas-ext-batch10/MisterQueen && make clean && make -j4
cp bin/release/main ~/Desktop/workdir/open-tas-bench/harness/adapters/ext_c_misterqueen/bin/misterqueen
python3 harness/adapters/ext_c_misterqueen/run_and_verify.py
python3 scripts/validate_submission.py
```
