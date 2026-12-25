# marianodato/Pacman (ext_c_pacman)

- **Upstream**: https://github.com/marianodato/Pacman
- **License**: MIT
- **Pinned commit**: `80794bbc891da57fa6bd8adcda28538d8a201b03` (`80794bbc891d`)
- **Local source reuse**: `/tmp/open-tas-ext-batch8/Pacman`
- **Runtime**: Native C (`clang -O2 -std=c11`), compiling unmodified `Pacman.c` against a headless `shim/ncurses.h` header and deterministic seeded `time()` shim.

## Game Mechanics & Clear Condition
- Upstream `Pacman.c` is a head-to-head race on a `153x38` ncurses arena between `good_pacman` (player, starts `(0, 0)`) and `bad_pacman` (greedy AI, starts `(153, 38)`, clamped to `(139, 31)`), both moving at `velocity = 4`.
- First to `100` points (`10` food pickups, `+10` each) triggers `YOU WIN!` (`score_good == 100`) or `YOU LOSE!` (`score_bad == 100`).
- **Clear condition**: Full match victory (`score_good == 100`, `outcome == "win"`, `solved: true`) before the enemy reaches `100`.
- `generate_food()` calls `srand(time(NULL))` on every pickup; `headless_driver.c` injects a deterministic SplitMix64-based `headless_time()` sequence keyed by `--seed` and call index so runs are strictly reproducible and distinct seeds yield distinct food spawns.
- Action alphabet: `U` (`KEY_UP`), `D` (`KEY_DOWN`), `L` (`KEY_LEFT`), `R` (`KEY_RIGHT`), `N` (no-op).

## Build & Verify
```bash
chmod +x harness/adapters/ext_c_pacman/build.sh harness/adapters/ext_c_pacman/run_and_verify.py
harness/adapters/ext_c_pacman/build.sh
python3 harness/adapters/ext_c_pacman/run_and_verify.py
python3 scripts/validate_submission.py
```
