# UPSTREAM: yunusemreyldz07/SoloEngine (Deep Search d12/d14/d16 Probe)

- **Upstream Repository**: https://github.com/yunusemreyldz07/SoloEngine
- **Engine Identity**: `Solo 2.2.0` by Yunus Emre (C++23, 512HL NNUE embedded in `nnue_data.h`, ~3100+ CCRL claimed)
- **License**: MIT (`LICENSE`)
- **Pinned Commit**: `a1df7595d970247f541db9df4cab7f6cb218c5f4` (`a1df7595d970`)
- **Reused Binary (read-only)**: `harness/adapters/ext_cpp_soloengine/bin/soloengine` (unmodified upstream build from `/tmp/open-tas-ext-batch17/_solo_bin`; `ext_cpp_soloengine/` is not modified)

## Upstream Build Configuration (`Makefile`)

```makefile
CXX := g++
CXXFLAGS := -O3 -std=c++23 -ffast-math -flto -flto-partition=one -march=native -pthread
LINKER := -lm -s
```

Sources compiled: `main.cpp`, `uci.cpp`, `board.cpp`, `movegen.cpp`, `movepicker.cpp`, `search.cpp`, `evaluation.cpp`, `bitboard.cpp`, `history.cpp`, `nnue.cpp`, `datagen.cpp` (with embedded 512HL weights in `nnue_data.h`).

## Deep-Search Probe (`ext_cpp_soloengine_d16`)

- **Purpose**: Push SoloEngine beyond its prior `d10` baseline (5/10 solved in 176,815 nodes) to fixed depths **`12, 14, 16`** with a safe `20s`/FEN cap, specifically testing whether deeper search cracks globally unsolved **`wac002_hard_rook_sac`** (`b3b2`) and **`lucena_endgame`** (`c1c4`).
- **UCI Options**: `Hash` = `32` MB, `Threads` = `1`, `Use_NNUE` = `true`.
- **Determinism & Timeout Policy**: `run_and_verify.py` launches a fresh subprocess per FEN per depth with a `20.0s` per-FEN timeout, keeps only `info depth ...` lines (ignoring `info string`), strips timing tokens (`time <ms>` and `nps <n>`), and verifies double-run SHA-256 identity across all 10 canonical tactical/endgame FENs. Misses and timeouts are recorded honestly.
