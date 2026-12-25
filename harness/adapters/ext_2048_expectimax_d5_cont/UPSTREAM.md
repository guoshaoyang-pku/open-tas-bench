# Upstream: `gabrielecirulli/2048` (`ext_2048_expectimax_d5_cont` — Continuation Past 16384 Toward 32768 / Game Over)

- **Repository:** https://github.com/gabrielecirulli/2048
- **Pinned Commit SHA:** `478b6ec346e3787f589e4af751378d06ded4cbbc`
- **License:** MIT License (Copyright (c) 2014 Gabriele Cirulli)
- **Adapters Reused (read-only):**
  - `harness/adapters/ext_2048/adapter.js`
  - `harness/adapters/ext_2048_expectimax_d5/` (compiled `solver` binary invoked read-only)
- **Level ID:** `standard-4x4-target-32768`
- **Win Condition:** Reach tile `>= 32768` (`keepPlayingAfterWin = true`, `max_moves = 40000`). Both runs stopped at true game over (`over = true`) with `max_tile = 16384`, so both are honestly recorded with `solved: false`.
- **Verification:** Both seeds were replayed from scratch in two independent fresh Node `vm` contexts via `replayTape()` with matching `stateHash`, `score`, `max_tile`, `empty_cells`, `over`, and `won`.

## Verified Results

| Seed | `16384` Milestone (move / score) | Final Max Tile | Final Score | Total Moves (`d5`/`d4`) | End Reason | `solved` (32768) | Nodes/s | Elapsed | Determinism Hash |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `42` | `7,439` / `209,968` | `16384` | `363,476` | `13,732` (`13,208`/`524`) | `game_over` | `false` | `83,695,447` | `40.7895s` | `sha256:df8462464f7c3f98bafc95b5ab63ada220d2ae4e8a069ef8545c08bb2f1adffa` |
| `99` | `7,459` / `210,064` | `16384` | `342,464` | `13,006` (`12,421`/`585`) | `game_over` | `false` | `69,798,844` | `47.2838s` | `sha256:215dd04837771371308283f2883f24a8eb80c2062190d258b07ca3fdc229287c` |
