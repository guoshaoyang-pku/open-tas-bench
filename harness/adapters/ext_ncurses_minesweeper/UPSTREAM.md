# JoshuaS3/ncurses-minesweeper (ext_ncurses_minesweeper)

- **Upstream**: https://github.com/JoshuaS3/ncurses-minesweeper
- **License**: MIT
- **Pinned commit**: `48085a200e5ba1b0431b64474d1c19da5226db1d`
- **Local source reuse**: `/tmp/open-tas-ext-batch7/ncurses-minesweeper`
- **Runtime**: Native C (`clang -O2 -std=c11`), compiles upstream `src/game/*.c` unmodified with a minimal `shim/ncurses.h` header (no ncurses GUI dependency).

## Notes
- `src/game/open.c`, `src/game/flag.c`, `src/game/done.c`, `src/game/constrain_movement.c`, and `src/game/game.c` only depend on `<ncurses.h>` for `KEY_*` constants, `beep()`, and `flash()`.
- `src/game/new.c` and `src/game/reset.c` call `time_us()` from `src/time.h`; `headless_driver.c` provides a deterministic `time_us()` returning the configured `--seed` so `srand(time_us())` produces repeatable boards.
- Default board is classic Beginner `9x9` with `10` mines (`71` safe cells), opening at center `(4, 4)`.
- Score metric is `safe_cells_opened` (`higher_is_better: true`), with full win status (`Done`) when all `71` safe cells are opened.
- Actions are cursor/input keystrokes (`U`, `D`, `L`, `R`, `F`, `O`) routed directly through upstream `game(&state, ch)`.

## Build & Verify
```bash
chmod +x harness/adapters/ext_ncurses_minesweeper/build.sh harness/adapters/ext_ncurses_minesweeper/run_and_verify.py
harness/adapters/ext_ncurses_minesweeper/build.sh
python3 harness/adapters/ext_ncurses_minesweeper/run_and_verify.py
python3 scripts/validate_submission.py
```
