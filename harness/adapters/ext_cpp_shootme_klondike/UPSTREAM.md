# Upstream Metadata: ShootMe/Klondike-Solver

- **Repository**: https://github.com/ShootMe/Klondike-Solver
- **Commit SHA**: `40c8bf93c0a66e34182b0e2ff60dc37393ac17ce`
- **License**: MIT License (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: C++ (C++11)
- **Batch**: Batch 64 `PASS_CORE`
- **Adapter ID**: `ext_cpp_shootme_klondike`

## Core Integration

`driver.cpp` links directly against the unmodified upstream core solver files:
- `Card.h` / `Card.cpp`
- `HashMap.h`
- `Move.h` / `Move.cpp`
- `Pile.h` / `Pile.cpp`
- `Random.h` / `Random.cpp`
- `Solitaire.h` / `Solitaire.cpp`

No upstream source files are modified.

## Policies Compared

1. `baseline_bounded_fast_s150`: Single-pass `Solitaire::SolveFast(150, 0, 0)` (tight 150-state cap, zero multi-pass shift heuristics).
2. `tas_upstream_fast_solver`: Full upstream 3-pass `/FAST` strategy from `KlondikeSolver.cpp` (`SolveFast(200000, 0, 0)`, `SolveFast(200000, 0, 4)`, `SolveFast(200000, 1, 4)`), selecting the minimal-move solution or highest foundation count.

## Determinism & Replay Verification

- Every deal uses a fixed deterministic seed (`Shuffle1(seed)`) or explicit canonical 156-digit deck string (`LoadSolitaire(deck)`).
- After each search, `driver.cpp` resets the board and replays every recorded move to assert `replay_foundation_cards == foundation_cards`.
- Every `(deal, policy)` pair is executed twice independently; `determinism_hash`, `actions_sha256`, and `state_sha256` must match identically across both runs.
