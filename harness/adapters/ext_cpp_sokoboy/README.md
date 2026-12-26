# `ext_cpp_sokoboy`

open-tas-bench adapter for [`celicom11/SokoBoy`](https://github.com/celicom11/SokoBoy) (MIT, commit `9114a3737a7012792646fb063f994918b05fbaae`), a single-threaded C++14 bitboard Sokoban solver featuring PI-Corrals, tunneling, dynamic deadlocks, Kuhn matching, ReverseSphere, and Hungarian LBE.

## Linux Portability Shim (Zero Upstream Edits)

- `include_shim/io.h`: POSIX stub (`<unistd.h>`) plus MSVC compatibility macros (`__declspec`, `abstract`, `_ASSERT`, `_MAX_PATH`, `_countof`, `_O_U16TEXT`, `_setmode`, `_fileno`).
- `include_shim/fstream`: Thin `#include_next <fstream>` wrapper adding `open(const wchar_t*, ...)` via `std::filesystem::path`.
- `include_shim/stdafx.h`: Case-compatibility redirect to `StdAfx.h`.
- `Reporter.cpp` is UTF-16LE encoded upstream; convert to UTF-8 via `iconv -f UTF-16LE -t UTF-8` into the build scratch directory before compiling.

## Solvers Benchmarked

- `baseline_greedy` (`agent_id=baseline_greedy_manhattan`): Push-level greedy best-first search directly on SokoBoy's board primitives using sum-of-Manhattan-distances heuristic (no PI-Corrals, no dynamic deadlocks, no ReverseSphere, no Hungarian LBE, no tunneling), capped at `node_cap=2500`.
- `astar` (`agent_id=sokoboy_astar_picorral_hungarian`): Upstream `Sokoban::Search` with `SQPQueue` (PI-Corrals, tunneling, dynamic deadlocks, ReverseSphere `rsm_depth=1`, Hungarian LBE), wrapped in `CappedPQueue` at `node_cap=50000`.

Both solvers expand push-stage paths into exact single-step `U`/`L`/`D`/`R` actions via deterministic BFS, and `run_and_verify.py` double-runs every `(level, solver)` pair and independently replays every action sequence in pure Python.

## Curated Levels (`levels/`)

8 upstream puzzles from `celicom11/SokoBoy/Puzzles/` spanning `easy`, `medium`, `hard`, and `expert`:
- `easy_zone26_14` (`Zone26_14.xsb`)
- `easy_ionic40` (`IonicCatalistsXX_40.xsb`)
- `medium_murase45` (`yoshio-murase_45.xsb`)
- `medium_zone26_63` (`Zone26_63.xsb`)
- `hard_zone26_62` (`Zone26_62.xsb`)
- `hard_ionic79` (`IonicCatalists_79.xsb`)
- `expert_dve_dorogi71` (`grigr2001_Dve_dorogi_71.xsb`)
- `expert_cheburek12` (`grigr2001_Cheburek_12.xsb`)
