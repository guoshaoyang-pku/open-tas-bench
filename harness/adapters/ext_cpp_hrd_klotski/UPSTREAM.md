# Upstream Metadata: dnomd343/HRD_Database

- **Repository**: https://github.com/dnomd343/HRD_Database
- **Commit SHA**: `82f8389a6deff4540fadffa0c08d6d2987cae517`
- **License**: MIT License (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: C++ (C++17)
- **Batch**: Batch 63 `PASS_CORE`
- **Adapter ID**: `ext_cpp_hrd_klotski`

## Core Integration

Links directly against unmodified upstream core optimal BFS solver files:
- `src/engine/HRD_cal.h` / `src/engine/HRD_cal.cpp`

The full CLI database builder (`main.cpp`), analyzers (`HRD_analy.*`, `HRD_group.*`, `HRD_statistic.*`), legacy code, and visual assets are excluded.

## Board Encoding Notes

- 4×5 grid (`x ∈ [0,3]`, `y ∈ [0,4]`) encoded as a 36-bit unsigned integer (9 hex characters).
- High nibble (`code >> 32`) is the linear index `y*4 + x` of the 2×2 Cao Cao block's top-left corner (`0..2, 4..6, 8..A, C..E`).
- Remaining 32 bits encode all remaining cells (pieces and empty spaces) in row-major order by top-left corner, 2 bits each: `00`=empty, `01`=2×1 horizontal, `10`=1×2 vertical, `11`=1×1 soldier.
- Goal condition: `(code >> 32) == 0xD` (Cao Cao top-left at `(1, 3)`, centered at the bottom exit).
- One move slides a single piece continuously through empty cells (including turning corners) without lifting it.
