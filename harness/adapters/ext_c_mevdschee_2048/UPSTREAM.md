# Upstream Source: `mevdschee/2048.c`

- **Adapter ID**: `ext_c_mevdschee_2048`
- **Repository**: https://github.com/mevdschee/2048.c
- **Commit SHA**: `6e6255cb27a3bc296f8bb418bb80bf6fce625525` (`6e6255cb27a3`)
- **Language**: C (C99)
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Batch 64 Smoke Status**: `PASS_CORE` (`./2048 test`: 13/13 passed)

## Determinism & Adaptation Notes

- `driver.c` includes upstream `2048.c` verbatim (renaming `main` and `addRandom` via preprocessor macros) so every board transition uses upstream `moveUp`, `moveLeft`, `moveRight`, `moveDown`, `countEmpty`, and `gameEnded`.
- Upstream `addRandom` calls `srand(time(NULL))` and `rand()`. Our driver replaces it with a platform-independent **SplitMix64** PRNG (`det_add_random`) while preserving the exact empty-cell scan order (`x = 0..3`, `y = 0..3`) and 90%/10% tile distribution (`2` vs `4`).
- Compiled with `gcc 11.4.0` using `-O2 -std=c99 -ffp-contract=off -fno-fast-math -fno-math-errno -Wall -Wextra` on `pro5kvrdma2` (zero GPU, `nice -n 10`, `/dev/shm/mevdschee_2048_work`).
- Heuristic search uses pure 64-bit integer (`int64_t`) arithmetic for cross-platform bit-exact determinism.

## Policies Compared (Target Tile: `2048`)

- `baseline_greedy`: 1-ply greedy policy maximizing `delta_score * 10 + empty_cells` with fixed tie-break `U > L > R > D`.
- `tas_expectimax`: Adaptive-depth expectimax (`depth = 2` when `empty > 4`, `depth = 3` when `empty <= 4`) over both `2` (0.9) and `4` (0.1) chance nodes with a top-left snake gradient, empty-cell, smoothness, merge-count, cubic monotonicity, and corner-anchor heuristic.
