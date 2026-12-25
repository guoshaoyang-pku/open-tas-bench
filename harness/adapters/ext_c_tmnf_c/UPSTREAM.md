# Upstream: `adonis-singh/TMNF-C`

- **Repository**: https://github.com/adonis-singh/TMNF-C
- **License**: MIT (original code; copyright 2026 adonis-singh)
- **Commit SHA**: `eb6be045970e`
- **Build**: 29/29 unmodified `src/*.c` objects compiled with `gcc 11.4.0` using exact upstream bit-exact FP flags:
  `-std=c11 -O2 -Wall -Wextra -ffp-contract=off -fno-fast-math -fno-math-errno -fno-tree-slp-vectorize`
- **Determinism**: Zero RNG calls, zero wall-clock calls, zero DOM dependencies.
- **Game Asset Honesty Note**: Upstream `TMNF-C` does **not** bundle proprietary TrackMania Nations Forever assets (`TMNF_GAME_MASK`, `.trk` track snapshots, vehicle tuning snapshots, or campaign route captures). This adapter constructs a self-contained synthetic Stadium-like vehicle fixture (`CSceneVehicleCarModel6Tuning` + `CFuncKeys_Compile`-backed curves + Asphalt/Grass `TMNFVehicleGroundMaterial` + empty `TmnfTrackWater` map) and a 3-checkpoint S-chicane time-trial course (`tmnf_c_synthetic_chicane`, 100 Hz / 10 ms per tick) driven directly through `TMNF-C`'s unmodified physics entry points:
  - `CTrackManiaControlPlayerInput_UpdateVehicleStateFromInputs()`
  - `CSceneVehicleCar_ComputeForcesModel6()`
  - `CHmsZoneDynamic_PhysicsStep2(&world, 10)`
