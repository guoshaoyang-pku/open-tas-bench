# Upstream Metadata — `ext_cpp_hex_game_ai`

- **Repository**: https://github.com/CL-BZH/Hex_game_AI
- **License**: MIT (`UPSTREAM_LICENSE`, Copyright (c) 2021 Christophe Louargant)
- **Pinned Commit**: `bd4513fb9d28ae7cd169b0dab8cd5c93b6e47160`
- **Language**: C++20 (header-only core: `hex_board.h`, `hex_machine_engine.h`, `hex_machine_mc.h`, `hex_machine_mcts.h`, `unionfind.h`, `shortestpath.h`, `graph.h`)
- **Smoke Batch**: Batch 60 (`PASS_CORE`)
- **Build Host**: `pro5kvrdma2` (`g++ 11.4.0`, `nice -n 10`, zero GPU, `/dev/shm/hex_game_ai_work` cleaned after run)

## Determinism Shim

Upstream `HexMachineEngine` declares `std::random_device rd;` and `HexMachineMCTS` seeds `std::mt19937 gen(rd());` per search call, optionally bounded by wall-clock `time_ms`.

`driver.cpp` leaves upstream headers untouched and applies a zero-edit compile-time shim:
1. Redefines `std::random_device` to `det_shim::DetRandomDevice` (deterministic splitmix64 counter seeded per ply and role from `rng_seed = 107`).
2. Runs `HexMachineMCTS` with `threads = 1` and `time_ms = 0` (fixed iteration budget `board_size^2 * factor`).

## Benchmark Design

8 curated Hex scenarios across 5×5, 7×7, 9×9, and 11×11 (empty and preset midgame/opening positions, both P1 and P2 perspectives), comparing:
- **`mcts_low`** (baseline): upstream `HexMachineMCTS` with low playout budget (`factor=4`, `threads=1`, `time_ms=0`).
- **`mcts_tas`** (TAS agent): upstream `HexMachineMCTS` with higher playout budget (`factor=48` on 5×5/7×7/9×9, `factor=32` on 11×11, `threads=1`, `time_ms=0`).
- **Fixed opponent**: upstream `HexMachineMCTS` (`mcts_opp`, `factor=12`, `threads=1`, `time_ms=0`).

All 16 replays are double-run verified (`determinism_hash`, `actions_sha256`, `state_sha256`).
