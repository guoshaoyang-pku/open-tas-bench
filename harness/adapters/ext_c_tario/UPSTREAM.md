# ext_c_tario — Upstream Attribution & Adapter Notes

- **Upstream Repository**: https://github.com/jcaldwell-labs/tario
- **Pinned Commit SHA**: `391cdd616ff295a63a64883bc42790a25ecfd235`
- **License**: MIT (`LICENSE` at repository root, Copyright (c) 2024 jcaldwell-labs)
- **Language / Engine**: Pure C99, fixed 60 Hz (`dt = 1.0f / 60.0f`), ASCII side-scrolling platformer with coyote time (`0.15s`), jump buffering (`0.10s`), and variable jump height (`JUMP_CUT_MULTIPLIER = 0.5f`).
- **Determinism / TRUE-TAS Verification**: 0 `rand()` / 0 `srand()` / 0 RNG calls. Headless driver (`headless_driver.c`) links directly against unmodified upstream `src/player.c` and `src/level.c` and replicates `check_collisions()` / `respawn_player()` from `src/game.c` verbatim with zero terminal, clock, or sleep calls.
- **Level Geometry**: `200 x 50` tiles, spawn `(5.0, 40.0)`, goal flag at `x=192, y=42..44`, 26 coins total, 2 spike gauntlets.
- **Discrete 6-Action Alphabet**: `N`, `L`, `R`, `J`, `LJ`, `RJ` (edge-triggered jump press & release for variable jump height).
- **Speedrun Metric**:
  - `final_score = (victory ? 100000 : 0) - ticks + coins_collected * 100 - deaths * 10000` (`higher_is_better: true`).
  - Theoretical minimum ticks from `x=5.0` to `x=192.0` at air `MOVE_SPEED=15.0` tiles/s (60 Hz): `ceil(187 / 15 * 60) = 748` ticks.
- **Determinism Hash**: SHA-256 over the full per-tick trace of IEEE-754 hex bit patterns for `(x, y, vel_x, vel_y, coyote_timer, jump_buffer_timer)` plus `(on_ground, is_dead, victory, coins_collected, deaths, anim_state)`.
