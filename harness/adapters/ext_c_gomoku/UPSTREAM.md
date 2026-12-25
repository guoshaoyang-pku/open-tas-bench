# kigster/gomoku-ansi-c (ext_c_gomoku)

- **Upstream**: https://github.com/kigster/gomoku-ansi-c
- **License**: MIT
- **Pinned commit**: `8c72aa931c5190e4e35732d4ebf5c864f46ad7d9` (`8c72aa931c51`)
- **Local source reuse**: `/tmp/open-tas-ext-batch13/gomoku-ansi-c`
- **Runtime**: Native C Gomocup AI engine (`clang -O2 -DNO_JSON`), unmodified upstream source (`gomoku-c/src/gomoku/` + `gomoku-c/src/gomocup/`) compiled directly to `harness/adapters/ext_c_gomoku/bin/gomoku`.
- **Ruleset**: Standard Gomoku (15x15 board, exact 5-in-a-row wins; overlines of 6+ do not win).

## Build Command
```bash
mkdir -p harness/adapters/ext_c_gomoku/bin
cd /tmp/open-tas-ext-batch13/gomoku-ansi-c/gomoku-c
clang -Wall -Wextra -Wno-sign-compare -O2 -DNO_JSON \
  -Isrc/gomoku -Isrc/gomocup \
  src/gomoku/gomoku.c src/gomoku/board.c src/gomoku/game.c src/gomoku/ai.c \
  src/gomocup/main.c src/gomocup/protocol.c src/gomocup/coords.c src/gomocup/time_budget.c \
  -lm -o "$OLDPWD/harness/adapters/ext_c_gomoku/bin/gomoku"
```

## Benchmark Suites
1. **`hard-tactical-v1`** (6 classic Standard Gomoku tactical positions, evaluated via Gomocup `BOARD`/`DONE` with `INFO timeout_turn 5000`, fresh subprocess per position):
   - `p1_broken_four_win`: gapped 4-in-a-row immediate win (`7,7`)
   - `p2_block_broken_four`: emergency block of opponent diagonal gapped 4 (`7,7`)
   - `p3_double_three_fork`: double-open-three fork creation (`7,7`)
   - `p4_four_three_vcf`: forcing Four-Three (VCF) attack (`7,8`)
   - `p5_block_four_three_trap`: defensive anti-VCF block of opponent Four-Three (`7,8`)
   - `p6_overline_trap_exact5`: Standard Gomoku overline trap (exact 5 at `7,3` vs 6-in-a-row overline at `7,8`)
2. **`match-vs-naive-black-v1`**: full 15x15 Standard Gomoku match (`gomoku` as Black vs deterministic `naive_adjacent` as White).
3. **`match-vs-naive-white-v1`**: full 15x15 Standard Gomoku match (`naive_adjacent` as Black vs `gomoku` as White).

## Verify
```bash
python3 harness/adapters/ext_c_gomoku/run_and_verify.py
python3 scripts/validate_submission.py
```
