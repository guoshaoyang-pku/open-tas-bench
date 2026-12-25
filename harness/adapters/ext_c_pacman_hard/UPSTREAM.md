# marianodato/Pacman — Hard Endurance Gauntlet (`ext_c_pacman_hard`)

- **Upstream**: https://github.com/marianodato/Pacman
- **License**: MIT
- **Pinned commit**: `80794bbc891da57fa6bd8adcda28538d8a201b03` (`80794bbc891d`)
- **Read-only binary reuse**: `harness/adapters/ext_c_pacman/bin/pacman_headless` (compiled from unmodified upstream `Pacman.c` + headless ncurses/SplitMix64 `time()` shim; zero modifications to `ext_c_pacman/`).

## Why This Variant Exists
Upstream `marianodato/Pacman` is **not** a classic walled pellet maze with four ghosts — it is a head-to-head race on a `153x38` ncurses arena between `good_pacman` (player, starts `(0, 0)`) and `bad_pacman` (greedy AI, starts clamped at `(139, 31)`), first to `100` points (`10` food pickups, `+10` each).

In the standard single-match adapter (`ext_c_pacman`), a simple greedy hitbox-interior seeker wins easily (`29/30` seeds sampled, `100-50` in `184` ticks on `seed 42`).

## Strict Full-Clear Endurance Win Condition
`ext_c_pacman_hard` runs the unmodified upstream binary across a **10-round sudden-death endurance gauntlet** (`rounds = 0..9`, deterministic per-round seed `round_seed = base_seed * 1000 + round_idx`):

- **Total target**: `100` player food pickups (`1,000` cumulative player points, `remaining_pellets == 0`).
- **Sudden-death termination**: Stops immediately upon the first match loss (`outcome == "lose"`, enemy reaches `100` first) OR when cumulative ticks reach `max_ticks = 2000`.
- **Strict clear rule** (`solved: true`):
  1. All `10` rounds won (`rounds_won == 10`, `cumulative_score == 1000`, `remaining_pellets == 0`), **AND**
  2. Zero match losses (`outcome == "win"` on every round), **AND**
  3. Dominant score margin (`cumulative_enemy_score <= 200`, i.e., average `<= 20` enemy points/round), **AND**
  4. Completed within `2,000` cumulative ticks (`total_ticks <= 2000`).

Partial score or surviving without clearing all 10 rounds records `solved: false`, exact `remaining_pellets`, and exact `death_tick` when caught/outscored.

## Agents & Verify
- `baseline_noop`: Sends `N` every tick.
- `scripted_food_racer`: Built-in greedy hitbox-interior food seeker from `ext_c_pacman/bin/pacman_headless`.

```bash
python3 harness/adapters/ext_c_pacman_hard/run_and_verify.py
python3 scripts/validate_submission.py
```
