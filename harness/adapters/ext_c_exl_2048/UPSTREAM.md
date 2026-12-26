# Upstream Attribution: EXL/2048

- **Repository**: `EXL/2048`
- **URL**: https://github.com/EXL/2048
- **Commit SHA**: `b20231991a9778ffc35adeacf958ebef04fe3dd3` (Batch 62 short SHA: `b20231991a97`)
- **Language**: C (C11)
- **License**: MIT (`License.md`, copied verbatim to `UPSTREAM_LICENSE`)
- **Copied core files (unmodified)**:
  - `upstream/2048.h` (from `src/2048.h`)
  - `upstream/2048.c` (from `src/2048.c`)

## Determinism Shim

`upstream/2048.c` is compiled unmodified with:

```
-Drand=exl_det_rand -Dsrand=exl_det_srand -Dtime=exl_det_time
```

so the headless wrapper (`driver.c`) injects a deterministic `xorshift32` PRNG seeded per scenario, completely eliminating wall-clock (`time(NULL)`) and libc `rand()` nondeterminism.

## Upstream Spawn Distribution

In `src/2048.c`, `E_RANDOM` is `((unsigned int) rand() % 100 + 1)`:
- Cell index: `(E_RANDOM * size / 100) % size`
- Tile value: `(E_RANDOM < 90) ? 2 : 4` (89% `2`, 11% `4`)
