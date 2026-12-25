# Upstream: `jakesgordon/javascript-gauntlet` (`ext_js_gauntlet_hard`)

- **Repository:** https://github.com/jakesgordon/javascript-gauntlet
- **Pinned Commit SHA:** `2f9020dc642ba3bf98fd20a5251bed5c9d84d924`
- **License:** MIT License (code, verified in `LICENSE`). Third-party media assets (sprites, sound effects, music) are **not** copied or redistributed in this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch6/javascript-gauntlet`
- **Reused Adapter (Read-Only):** `harness/adapters/ext_js_gauntlet/adapter.js` (zero modifications to `ext_js_gauntlet/`).

## Task & Strict Win Condition

- **Start State:** `Dungeon One` (`level_index = 8`, `levels/level1.png`), `WARRIOR`, `seed = 42`, `60 Hz`.
  - Starting HP: `500`
  - Generators on Dungeon One: `5` (8 HP each, 100 pts each)
  - Treasures on Dungeon One: `16` (`2` keys, `3` health, `1` potion, `0` poison)
  - Doors on Dungeon One: `28`
  - Exit: `(960, 800)`
- **Horizon Budget:** `18,000` ticks (300 seconds @ 60 Hz), exceeding the Warrior's `15,000`-tick pure `autohurt` starvation ceiling (`1 HP` lost every `30` ticks / `0.5s` without health pickups).
- **Strict Full-Clear Win Condition:** `solved === true` requires **both** destroying **all 5** Dungeon One generators **and** reaching the exit to descend to `Dungeon Two+` while alive (or winning `Dungeon Ten`). Partial score or survival alone is recorded honestly as `solved: false`.

## Determinism Contract

- Uses `harness/adapters/ext_js_gauntlet/adapter.js` read-only: fresh Node.js `vm` context per run, seeded 32-bit LCG (`seed=42`), virtualized `Date.now()` / `Date` / `setTimeout` / `requestAnimationFrame` advancing strictly by `1000 / 60` ms per tick.
- `run_and_verify.js` executes each run twice (record + independent replay) and asserts exact match on `determinism_hash`, `final_score`, `frames_or_moves`, `final_health`, and `death_tick`.

## Verified Replays (`seed=42`, Dungeon One Full-Clear Hard, `max_frames=18000`)

| Agent | Replay File | `solved` | End Reason | Death Tick / Frames | Score | HP | D1 Generators Destroyed | Max Level | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `baseline_noop` | `submissions/runs/ext_js_gauntlet_hard_baseline_noop_seed42.json` | `false` | `death` | `15000` | `0` | `0` | `0/5` | `8` | `sha256:ea6ca93e8eb12784652ce7905d29285097e8febc5ea009e2bb281509eca32f99` |
| `scripted_bfs_combat` | `submissions/runs/ext_js_gauntlet_hard_scripted_bfs_combat_seed42.json` | `false` | `death` | `10472` | `1390` | `0` | `0/5` | `8` | `sha256:4fd937648c13b9172cf80ec8469567ebef536808b2900ebba9e28b1ff62a1acd` |

- `baseline_noop` dies to `autohurt` starvation at tick `15,000` (`151` monsters alive, `16` treasures untouched).
- `scripted_bfs_combat` actively engages monsters and collects treasure (`score=1390`, `135` monsters alive, `15` treasures remaining) but is overwhelmed and dies at tick `10,472` before destroying any generator or reaching the exit.
