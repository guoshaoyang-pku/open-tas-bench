# Davidslv/rogue — Classic Rogue 5.4.4 Long-Horizon Permadeath Descent (`ext_c_rogue544_deep`)

- **Upstream**: https://github.com/Davidslv/rogue
- **License**: BSD-3-Clause
- **Pinned commit**: `f4653c2a2ee6981a73abe9dfda055134285e1e79` (`f4653c2a2ee6`)
- **Base adapter (reused read-only)**: `harness/adapters/ext_c_rogue544/` (`bin/rogue54`, `run_and_verify.py` loaded with `sys.dont_write_bytecode = True`)

## Design & Isolation
This track extends the existing `ext_c_rogue544` Rogue 5.4.4 benchmark from a `1,500`-tick cap to a `5,000`-tick budget across two seeds (`42`, `99`) so that permadeath strikes naturally instead of stopping at a timeout. No upstream C source or `ext_c_rogue544/` files are modified.

## Strict Clear Target
`dungeon_amulet_of_yendor_5k`: Reach dungeon floor `26+`, retrieve the **Amulet of Yendor**, and escape alive (`max_ticks = 5000`). Both runs end in permadeath and honestly record `solved: false`.

## Agents & Replays (Double-Run SHA-256 Verified)
- `scripted_explorer_combat` (`seed=42`): Pure-Python VT100 24x80 screen parser + BFS explorer/combat agent. Reaches floor `6` with `374` gold, `xp=L3/39`, `hp=28/28`; **killed by starvation** at tick `3024` (`solved=false`, `sha256:85c8022cda8dd070df38db9a74fb22dd742ed96874b376b3597e514a45c44ba7`).
- `scripted_explorer_combat` (`seed=99`): Same agent on seed `99`. Reaches floor `2` with `74` gold, `xp=L2/14`, `hp=2/19`; **killed by a hobgoblin** at tick `657` (`solved=false`, `sha256:2c929050a2aefe020ca655332a13e4c47c353aa9d93fca0c77207af00653c951`).

```bash
python3 -B harness/adapters/ext_c_rogue544_deep/run_and_verify.py
python3 scripts/validate_submission.py
```
