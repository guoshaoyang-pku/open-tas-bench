# Upstream Provenance: `ext_c_sokoban_cli`

- **Repository:** https://github.com/danroxha/sokoban-cli
- **Commit SHA:** `53e31ddcb6df111c5998f56a71fcd8653982e180`
- **Short SHA:** `53e31ddcb6df`
- **License:** MIT (`LICENSE` copied verbatim to `UPSTREAM_LICENSE`)
- **Language:** C (zero external dependencies beyond libc)
- **Batch 57 Smoke Status:** `PASS_WITH_SHIM`
- **Genre:** Sokoban CLI puzzle game (Snake is banned; Sokoban is explicitly preserved)

## Headless Shim & Determinism Notes

- `shim/keyboard.h` defines the `__KEYBOARD_H__` header guard and provides `enum Keys` plus no-op headless stubs for `init_keyboard`, `close_keyboard`, `kbhit`, and `readch`, bypassing upstream `termios` terminal I/O in `lib/keyboard.h`.
- `headless_replay.c` executes every move through the unmodified upstream simulation functions:
  - `move_character` (`src/move.h`)
  - `move_boxes` (`src/move.h`)
  - `handle_boxes_on_target` (`src/logic.h`)
  - `check_puzzle_solution` (`src/logic.h`)
- Upstream `src/setting.h` assigns `boxes->list[i].id = rand();` and `game_state->time = time(0);`. The headless driver fixes `srand(0)` (and sequential `id = index + 1` after deterministic seeding) and omits wall-clock timestamps from state hashing for 100% determinism.
- Upstream `src/map.h:44` allocates `map.width` bytes per row without +1 for the NUL terminator (`-Wstringop-overflow`). The headless loader safely allocates `len + 1` bytes and strips `\r`/`\n`, applying the same `.` -> `' '` mapping as upstream `parse_file_map`.

## Levels Included (8 of 9 Upstream Maps)

- `world/level_1/level_1_1.map` (6 boxes)
- `world/level_1/level_1_2.map` (3 boxes)
- `world/level_1/level_1_3.map` (4 boxes)
- `world/level_1/level_1_4.map` (5 boxes)
- `world/level_1/level_1_5.map` (5 boxes)
- `world/level_1/level_1_7.map` (4 boxes)
- `world/level_2/level_2_1.map` (3 boxes)
- `world/level_2/level_2_2.map` (3 boxes)

(`level_1_6.map` is the 9th upstream map; the 8 selected cover both worlds and 3–6 box counts.)
