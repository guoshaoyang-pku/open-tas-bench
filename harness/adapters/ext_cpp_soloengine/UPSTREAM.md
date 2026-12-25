# UPSTREAM: yunusemreyldz07/SoloEngine

- **Upstream Repository**: https://github.com/yunusemreyldz07/SoloEngine
- **Engine Identity**: `Solo 2.2.0` by Yunus Emre (C++23, 512HL NNUE embedded in `nnue_data.h`, ~3100+ CCRL claimed)
- **License**: MIT (`LICENSE`)
- **Pinned Commit**: `a1df7595d970247f541db9df4cab7f6cb218c5f4` (`a1df7595d970`)
- **Source Checkout Reused**: `/tmp/open-tas-ext-batch17/SoloEngine` (unmodified upstream source)
- **Prebuilt Binary Reused**: `/tmp/open-tas-ext-batch17/_solo_bin` -> copied verbatim to `harness/adapters/ext_cpp_soloengine/bin/soloengine`

## Upstream Build Configuration (`Makefile`)

```makefile
CXX := g++
CXXFLAGS := -O3 -std=c++23 -ffast-math -flto -flto-partition=one -march=native -pthread
LINKER := -lm -s
```

Sources compiled: `main.cpp`, `uci.cpp`, `board.cpp`, `movegen.cpp`, `movepicker.cpp`, `search.cpp`, `evaluation.cpp`, `bitboard.cpp`, `history.cpp`, `nnue.cpp`, `datagen.cpp` (with embedded 512HL weights in `nnue_data.h`).

## UCI Options & Determinism Notes

- Options advertised: `Hash` (default 128 MB, set to `32` MB), `Threads` (default `1`, explicitly set to `1`), `Use_NNUE` (default `true`).
- On `position fen ...`, Solo prints an ASCII board diagram before emitting `info depth ...` lines and `bestmove <move>`.
- `run_and_verify.py` launches a fresh subprocess per FEN per depth with a 15s per-FEN timeout, keeps only `info depth ...` lines (ignoring `info string`), strips timing tokens (`time <ms>` and `nps <n>`), and verifies double-run SHA-256 identity across all 10 canonical tactical/endgame FENs at depths `2, 4, 6, 8, 10`.
