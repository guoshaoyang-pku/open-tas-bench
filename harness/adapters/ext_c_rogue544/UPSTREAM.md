# Davidslv/rogue — Classic Rogue 5.4.4 (`ext_c_rogue544`)

- **Upstream**: https://github.com/Davidslv/rogue
- **License**: BSD-3-Clause
- **Pinned commit**: `f4653c2a2ee6981a73abe9dfda055134285e1e79` (`f4653c2a2ee6`)
- **Binary**: `harness/adapters/ext_c_rogue544/bin/rogue54`

## Build & Determinism
The upstream C source files in `/tmp/open-tas-ext-batch11/rogue` are **completely unmodified**.

- Generated `config.h` out-of-tree via `configure --enable-scorefile=/tmp/open_tas_rogue544.scr --enable-lockfile=/tmp/open_tas_rogue544.lck` and stored a copy in `harness/adapters/ext_c_rogue544/build/config.h`.
- Compiled with `clang -O2 -DNCURSES_OPAQUE=0 -DHAVE_CONFIG_H -lcurses`, plus a minimal link-time shim (`harness/adapters/ext_c_rogue544/build/det_seed_link.c`) that overrides `time()` and `getpid()` via `dlsym(RTLD_NEXT, ...)` only when `ROGUE_SEED` is set.
- Verified deterministic seeding on `seed=42` (identical raw PTY output across repeated runs) and distinct dungeons on `seed=43`.

## Strict Clear Target
`dungeon_amulet_of_yendor`: Reach dungeon floor `26+`, retrieve the **Amulet of Yendor**, and escape alive without dying (`max_ticks = 1500`). Partial descent, gold collection, or surviving to tick cap records `solved: false`.

## Agents & Replays (Double-Run SHA-256 Verified)
- `baseline_noop` (`seed=42`): Sends `.` (wait in place; dismisses `--More--`). Killed by a kestrel on floor `1` at tick `9` (`gold=0`, `hp=3/12`, `solved=false`).
- `scripted_explorer_combat` (`seed=42`): Pure-Python VT100 24x80 screen parser + BFS explorer/combat agent (fights adjacent monsters, collects `*` gold and `:` food, remembers `%` stairs and descends with `>`, eats food when Weak/Faint, searches when stuck). Reaches floor `6` with `374` gold, `hp=28/28`, hits `max_ticks=1500` (`solved=false`).

```bash
python3 harness/adapters/ext_c_rogue544/run_and_verify.py
python3 scripts/validate_submission.py
```
