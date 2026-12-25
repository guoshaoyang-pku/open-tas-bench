# Sheep42/ncurses-snake (ext_sheep_snake)

- **Upstream**: https://github.com/Sheep42/ncurses-snake
- **License**: MIT
- **Pinned commit**: `0def0d67ee05e7a174e7a7ab636998f71f25f477`
- **Local source reuse**: `/tmp/open-tas-ext-batch8/ncurses-snake`
- **Runtime**: Native C (`clang -O2`), compiles unmodified `snake.c` with `-Dmain=snake_upstream_main` against `shim/ncurses.h` (headless ncurses + deterministic `time()`/`sleep()`/`usleep()` shim) into `bin/sheep_snake_headless`.

## Strict Clear Condition
- **Board size**: `30 x 16` (`480` cells). Upstream `createFood()` spawns food in `x in [10, maxX - 11]` (`10..19`) and `y in [5, maxY - 6]` (`5..10`), so `width > 20` and `height > 10` are required.
- **Clear target**: Reach `tailLength >= 240` (`>= 50.0%` board fill, `score >= 1175`, `235` foods eaten) within `max_steps = 5000` without game over.
- **Upstream quirk**: `snakeParts[255]` overflows at `tailLength == 255` (the array write happens before the reset check in `snake.c`). Capping the clear target at `240` keeps valid runs strictly inside array bounds.
- **Non-triviality / Anti-saturation**: Upstream `createFood()` does not reject cells occupied by the snake body, and the compact `10 x 6` food zone causes greedy agents to self-trap long before 50% fill. Both `baseline_noop` and `scripted_food_seeker` are honestly recorded as `solved: false`.

## Build & Verify
```bash
chmod +x harness/adapters/ext_sheep_snake/build.sh harness/adapters/ext_sheep_snake/run_and_verify.py
harness/adapters/ext_sheep_snake/build.sh
python3 harness/adapters/ext_sheep_snake/run_and_verify.py
python3 scripts/validate_submission.py
```
