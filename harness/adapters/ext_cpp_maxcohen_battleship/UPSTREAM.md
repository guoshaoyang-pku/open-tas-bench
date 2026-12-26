# Upstream Metadata — `ext_cpp_maxcohen_battleship`

- **Repository**: https://github.com/maxcohen31/Battleship
- **License**: MIT (`UPSTREAM_LICENSE`, Copyright (c) 2023 Emanuele)
- **Pinned Commit**: `b4089a6cfdab0e12cd992f52d67a481da885500e`
- **Language**: C++17 (single-file CLI core: `src/Battleship.cpp`)
- **Smoke Batch**: Batch 62 (`PASS_CORE`)
- **Build Host**: `pro5kvrdma2` (`g++ 11.4.0`, `nice -n 10`, zero GPU, `/dev/shm/maxcohen_battleship_work` cleaned after run)

## Zero-Edit Integration & Determinism Shim

Upstream `src/Battleship.cpp` defines a 10×10 board (`BOARD_SIZE = 10`) with 4 ships (`DESTROYER_SIZE = 2`, `SUBMARINE_SIZE = 3`, `BATTLESHIP_SIZE = 4`, `CARRIER_SIZE = 5`; marks `D`, `S`, `B`, `C`; water `~`, miss `O`, hit `X`), interactive `place_ship()` and `strike()` functions reading `std::cin` / writing `std::cout`, and a `random_turn()` helper using `std::random_device`.

`driver.cpp` leaves upstream `src/Battleship.cpp` untouched:
1. Includes `src/Battleship.cpp` after defining `#define main upstream_main` so `upstream_main` is bypassed (avoiding its interactive loop and the upstream `turn == 2` win-check quirk).
2. Drives the actual upstream `place_ship()` and `strike()` functions deterministically by redirecting `std::cin` and `std::cout` to in-memory stringstreams.
3. Never invokes `random_turn()`; turn order and fleet placements are strictly deterministic.

## Benchmark Design

8 diverse deterministic 10×10 Battleship fleet layouts with a fixed turn budget of 55 shots (`shot_budget = 55`), comparing:
- **`linear_scan`** (baseline): row-major scan `(0,0) -> (9,9)` without target-mode or probability inference.
- **`prob_density_tas`** (TAS policy): zero-cheat probability-density / parity hunt-and-target solver using only observed `miss` / `hit` / `sunk` feedback and remaining ship sizes.

All 16 replays (8 layouts × 2 policies) are double-run verified (`determinism_hash`, `actions_sha256`, `state_sha256`).
