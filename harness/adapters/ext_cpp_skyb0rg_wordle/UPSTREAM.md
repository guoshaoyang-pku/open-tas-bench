# Upstream Metadata: `ext_cpp_skyb0rg_wordle`

- **Repository**: `https://github.com/Skyb0rg007/wordle`
- **Commit SHA**: `3510d42a85bcd8b697b4a332e25c438f8cc68b12` (short: `3510d42a85bc`)
- **Language**: C++20 (`g++ -std=c++20 -O2`, requires `<bit>` `std::popcount`)
- **Genre**: Wordle word deduction game
- **License**: MIT License (Copyright (c) 2022 Skye Soss) — copied verbatim to `UPSTREAM_LICENSE`
- **Batch 62 Smoke Status**: `PASS_WITH_SHIM`
- **Core Files Linked**:
  - `wordle/include/wordle.hpp`
  - `wordle/src/wordle.cpp`
  - `driver/share/words.txt` (12,972 5-letter uppercase words; upstream `driver/share/credit.md` attributes list to `https://github.com/coolbutuseless/wordle`)
- **Shim Notes**:
  - Upstream `driver/` expects CMake-generated `resources.hpp`. This adapter bypasses `driver/` and compiles `driver.cpp` directly against upstream `wordle/include/wordle.hpp` and `wordle/src/wordle.cpp` with `-std=c++20 -O2`.
  - Uses upstream `wordle::Word`, `wordle::Color`, `wordle::Response`, `wordle::State` (`update`, `matches`, `final`, `serialize`) verbatim with zero upstream source modifications.
  - Zero randomness, zero wall-clock time, zero DOM/UI dependencies.
