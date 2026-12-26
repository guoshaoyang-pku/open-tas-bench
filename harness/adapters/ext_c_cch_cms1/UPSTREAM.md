# xusheng6/cch-cms1 (ext_c_cch_cms1)

- **Upstream**: https://github.com/xusheng6/cch-cms1
- **Batch**: Batch 60 `PASS_CORE`
- **Language**: C11 (Xiangqi preservation engine rewrite, UCI/UCCI)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Pinned commit**: `2ce3aa5358f07df9a5994b8f326ca0f341ef7e48` (`2ce3aa5358f0`)
- **Build & Execution Host**: `pro5kvrdma2` (`nice -n 10`, `gcc 11.4.0`, zero GPU, `/dev/shm/cch_cms1_work`, cleaned)

## Build Command (Preservation Target `cch`)
CMake selects `src/main.c` for the preservation engine `cch` (excluding `src/main_modern.c`):
```bash
gcc -std=c11 -O2 -Wall -Wextra -Iinclude \
  src/position.c src/movegen.c src/search.c src/book.c src/profiles.c \
  src/main.c src/protocol.c -pthread -o cch
```

Upstream regression test (`cch_tests`) passed (`ok`) with `-UNDEBUG`.

## Determinism & Benchmark Setup
- Opening book absent (`CCH_BOOK` unset, no `OPENING.LIB`), `Profile` defaults to `Unlimited`.
- Engine emits deterministic `info depth ... score cp ... nodes ... pv ...` with no `time`/`nps` fields.
- Fixed-depth matches: Red agent (`baseline` depth-1 vs `tas` depth-4) against Black opponent (depth-2) across 8 diverse deterministic Xiangqi openings and tactical middlegame positions.
- In Xiangqi, both checkmate and stalemate (`bestmove 0000`) are losses for the side to move; threefold repetition and 60-move non-capture/non-pawn clock (120 plies) are draws.
- 100% double-run match on `determinism_hash`, `actions_sha256`, and `state_sha256` across all 16 replay JSONs.

## Summary Results
- **Baseline (`depth-1` vs `depth-2`)**: 4 wins / 1 draw / 3 losses — **4.5 / 8.0** (4/8 solved)
- **TAS (`depth-4` vs `depth-2`)**: 7 wins / 1 draw / 0 losses — **7.5 / 8.0** (7/8 solved)
- All 16 replay JSONs stored in `submissions/runs/ext_c_cch_cms1_*.json`.

## Verify
```bash
python3 harness/adapters/ext_c_cch_cms1/run_and_verify.py --bin /path/to/cch --out-dir /path/to/runs --workers 4
python3 scripts/validate_submission.py
```
