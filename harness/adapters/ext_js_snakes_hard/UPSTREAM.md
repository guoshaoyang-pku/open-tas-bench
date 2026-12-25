# Upstream: `jakesgordon/javascript-snakes` (`ext_js_snakes_hard`)

- **Repository:** https://github.com/jakesgordon/javascript-snakes
- **Pinned Commit SHA:** `4ed98daa36d1c219576dabd3e67bc19236ab2b0b`
- **License:** MIT License for source code (`LICENSE`). Restricted media assets (`images/`, `sounds/`, `fonts/`) are **not** copied, loaded, or redistributed.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch6/javascript-snakes`
- **Reused Adapter (Read-Only):** `harness/adapters/ext_js_snakes/adapter.js` (zero modifications to `ext_js_snakes/`).

## Task & Strict Win Condition

- **Mode:** `Insane` difficulty (`difficultyIndex = 3`, `dstep = 0.03` s, `dscore = 1.50`), `48x36` toroidal wrap-around court (`1,728` total cells, `44` corner wall cells, `1,684` playable cells), `3x3` fruit hitboxes, `seed = 42`, `60 Hz`.
- **Initial State:** snake length `10`, head at `(45, 26)`, moving `LEFT`; each fruit grants `growth = 5` and `floor(random(1,9)) + floor(10 * snake.length * dscore)` score.
- **Horizon Budget:** `18,000` ticks (300 seconds @ 60 Hz, ~10,000 snake steps at `dstep = 0.03`).
- **Strict High-Fill Win Condition:** `solved === true` requires reaching **`>= 50%` playable board fill** (`snake_length >= 842` / `1,684` cells, requiring `>= 167` fruits eaten) **while alive** within `18,000` ticks. Survival alone or partial length/score is recorded honestly as `solved: false`.

## Determinism Contract

- Reuses `harness/adapters/ext_js_snakes/adapter.js` read-only: fresh Node.js `vm` context per run, seeded 32-bit LCG (`seed=42`), virtualized `Date.now()` / `Date` / `setTimeout` / `requestAnimationFrame` advancing strictly by `1000 / 60` ms per tick.
- `run_and_verify.js` executes each run twice (record + independent replay) and asserts exact match on `determinism_hash`, `final_score`, `snake_length`, `max_length`, `fruits_eaten`, `frames_or_moves`, `solved`, and `death_tick`.

## Verified Replays (`seed=42`, Insane 50% Fill Stress, `max_ticks=18000`)

| Agent | Replay File | `solved` | End Reason | Death Tick / Frames | Score | Length (`Fill %`) | Fruits | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `baseline_noop` | `submissions/runs/ext_js_snakes_hard_baseline_noop_seed42.json` | `false` | `max_ticks` | `null` / `18000` | `0` | `10` (`0.59%`) | `0` | `sha256:93e30692e9c6558c35047658bc60bd8687a16e0309540378764d59a4081f3b87` |
| `scripted_greedy_food_seeker` | `submissions/runs/ext_js_snakes_hard_scripted_greedy_food_seeker_seed42.json` | `false` | `death` | `1808` / `1808` | `74330` | `225` (`13.36%`) | `43` | `sha256:3cc143dfb24dbe50a62ec4e687d88975c00f72b4fbbd5a6fea311945d1c95660` |

- `baseline_noop` loops horizontally across the open toroidal row `y=26` for the full `18,000`-tick horizon without dying or eating any fruit (`length=10`, `score=0`, `0.59%` fill).
- `scripted_greedy_food_seeker` (toroidal BFS toward fruit with flood-fill safety fallback) eats `43` fruits and reaches `length=225` (`13.36%` fill, `score=74,330`) before trapping itself and dying at tick `1,808` — far short of the `842` length (`50%` fill) target.
