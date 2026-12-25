# jvns/snake (ext_jvns_snake)

- **Upstream**: https://github.com/jvns/snake
- **License**: MIT
- **Pinned commit**: `7b900e732b39c58bccfa8fab9fef9a36d4161392`
- **Local source reuse**: `/tmp/open-tas-ext-batch7/snake`
- **Runtime**: Native C (`clang -O2 -std=c11`), links `src/backend.c` standalone without `ncurses`.

## Notes
- `src/backend.h` declares `create_board(PointList* foods, PointList* snake, int xmax, int ymax)`, whereas `src/backend.c` defines `create_board(PointList* snake, PointList* foods, int xmax, int ymax)`. The headless driver passes `(create_snake(), NULL, width, height)` to match `src/backend.c` and `src/main.c`.
- Board size defaults to `20x15` with `6` foods and `max_steps = 200` (starting snake length `2` at `(2,3)->(2,2)`).
- Score is `foods_eaten = snake_length - 2`.

## Build & Verify
```bash
chmod +x harness/adapters/ext_jvns_snake/build.sh harness/adapters/ext_jvns_snake/run_and_verify.py
harness/adapters/ext_jvns_snake/build.sh
python3 harness/adapters/ext_jvns_snake/run_and_verify.py
python3 scripts/validate_submission.py
```
