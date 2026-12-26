# Upstream Provenance: `ext_c_csol`

- **Repository:** https://github.com/nielssp/csol
- **Commit:** `b3bd1938e20d890b5eafe9d620d74621aef1bf80` (`b3bd1938e20d`)
- **Language:** C (C99)
- **License:** MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Genre:** Solitaire/patience collection (`freecell` variant)
- **Batch:** External Smoke Batch 63 (`PASS_WITH_SHIM`)

## Headless Shim Notes
The upstream terminal UI (`src/main.c`, `src/ui.c`, `src/error.c`, etc.) depends on `ncurses.h`. The core card and rule engine (`src/card.c`, `src/game.c`) compiles cleanly headless with:

```
gcc -O2 -std=c99 -ffp-contract=off -fno-fast-math -fno-math-errno -Iupstream/src \
  -o csol_driver upstream/src/card.c upstream/src/game.c shim.c driver.c
```

`shim.c` provides minimal no-op stubs only for the four unused file-loader symbols (`combine_paths`, `file_exists`, `execute_file`, `execute_dir`) referenced by `load_game_dirs()`/`get_game()` in `src/game.c`. No upstream source files are modified.

`driver.c` constructs the FreeCell `Game` rule set via upstream `new_game()` / `new_game_rule()`, deals 8 deterministic Microsoft FreeCell deals (`1, 3, 5, 7, 11, 17, 23, 42`), runs two policies (`baseline_greedy` and `tas_best_first`), and replays every emitted move from scratch on a fresh upstream `csol` `deal_cards()` instance via `legal_move_stack()` / `move_to_foundation()` and `check_win_condition()`.
