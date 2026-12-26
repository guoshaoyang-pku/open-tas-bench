# Upstream Metadata: Geral-Yuan/Rush_Hour

- **Repository**: https://github.com/Geral-Yuan/Rush_Hour
- **Commit SHA**: `4c67cf773840112e1afdeb700f4f259b70d74630`
- **License**: MIT License (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: C++ (C++17)
- **Batch**: Batch 61 `PASS_CORE`
- **Adapter ID**: `ext_cpp_rush_hour_geral`

## Core Integration

Links directly against unmodified upstream core solver files:
- `src/BitBoard.h` / `src/BitBoard.cpp`
- `src/Solver.h` / `src/Solver.cpp`

The FLTK GUI files (`src/main.cpp`, `src/design.cpp`, `src/solve.cpp`, and `FL/Fl.H`) are excluded completely.

## Board Encoding Notes

- 6×6 grid stored as `rowBits[6]` (horizontal cars, `m=0`) and `colBits[6]` (vertical cars, `m=1`).
- `rowCnt[k]` / `colCnt[k]` track occupied cells per row/column for each orientation.
- For two cars of the same orientation in one line with total length 5, bit 7 (`1 << 7`) marks that the leading car has length 3 and the trailing car has length 2.
- All benchmark puzzles place the red target car alone horizontally on row 2 so the upstream `BitBoard::solved()` check and exit shift (`newBoard[0][2] <<= 5 - last_bit(0,2)`) are exact.
