# Upstream: paulpekkarinen/Agduria

- **Repository**: https://github.com/paulpekkarinen/Agduria
- **License**: MIT (`LICENSE.md`)
- **Pinned Commit**: `92c20b10724dcd7ba6ca3ccbf794600d8df01b7c`
- **Source Checkout**: `/tmp/open-tas-ext-batch14/Agduria` (unmodified)
- **Language / Standard**: C++20 (`g++ -O2 -std=c++20`)
- **Display Layer**: Curses (`<curses.h>`) replaced at compile time by `curses.h` headless stub in this directory
- **RNG Determinism**: `src/rng.cpp` (`std::random_device` + `std::mt19937` + `std::rand`) replaced at link time by `det_rng.cpp` with `agduria_set_seed(uint32_t)`

## Upstream Gameplay Notes (`92c20b10724d`)

Agduria is an early-stage/resumed ASCII curses roguelike. In commit `92c20b10724d`:
- `World` generates a 3-section dungeon (Entrance: 3-4 levels, Crystal Caves: 3-4 levels, Gnomish Mines: 2 levels) with `Stairs` node connections.
- `Site` / `Chart` generate real room-and-corridor dungeon terrain (`Mask::Floor`, `Mask::Corridor`, `Mask::Wall`, `Mask::Object`).
- `Player` supports 4-way movement (`Move_North`, `Move_East`, `Move_South`, `Move_West`) through `Command` / `Player::Run_Command`.
- Wall collision, stair traversal between floors, enemies, and combat are not yet implemented inside upstream `Player::Run_Command` / `Entity::Set_Location`.
- Our `deterministic_explorer` policy respects upstream `Chart` passability (`Mask::Floor`, `Mask::Corridor`, `Mask::Object`) via BFS to maximize real floor exploration within 400 steps without modifying upstream logic.

## Strict Hard Target

- **Target**: Reach Gnomish Mines (dungeon floor 8+) via stairs, defeat 10+ dungeon monsters, and clear 100% of floor tiles within 400 steps.
- Because stair descent and combat are unimplemented in upstream `92c20b10724d`, both `baseline_noop` and `deterministic_explorer` honestly record `solved: false`.

## Build & Run

```bash
UPSTREAM=/tmp/open-tas-ext-batch14/Agduria/src
ADAPT=harness/adapters/ext_agduria
g++ -O2 -std=c++20 -Wno-deprecated-declarations \
  -I"$ADAPT" -I"$UPSTREAM" \
  "$ADAPT/driver.cpp" "$ADAPT/det_rng.cpp" \
  $(ls "$UPSTREAM"/*.cpp | grep -v '/main\.cpp$' | grep -v '/rng\.cpp$') \
  -o "$ADAPT/agduria_headless"
python3 "$ADAPT/run_adapter.py"
```
