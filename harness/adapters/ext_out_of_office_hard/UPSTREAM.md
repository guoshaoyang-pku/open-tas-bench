# Upstream: `js13kGames/out-of-office` (`ext_out_of_office_hard`)

- **Repository:** https://github.com/js13kGames/out-of-office
- **Pinned Commit SHA:** `85075a690e4096dbb7cdd37fc8fbe76ad53d6835`
- **License:** Apache-2.0
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch7/out-of-office`
- **Adapter Reused (Read-Only):** `harness/adapters/ext_out_of_office/adapter.js`

## Available Difficulties (`src/20_data.js`)

| Index | Name | Multiplier (`DM`) | Effect |
| --- | --- | --- | --- |
| `0` | `EASY` | `0.7x` | Enemy HP and spawn counts scaled by `0.7` |
| `1` | `NORMAL` | `1.0x` | Default mode used by `ext_out_of_office` |
| `2` | `HARD` | `1.4x` | Max difficulty; enemy HP and spawn counts scaled by `1.4` |

## Survival Gauntlet & Boss Rota (`src/20_data.js`, `src/74_enemies.js`)

- Waves advance every `1800` ticks (30 s at 60 Hz; `2400` ticks with `OVERTIME`).
- Every 5th wave spawns from `BK = [3, 8, 9, 10, 11]` (in pairs from wave 30+):
  - Wave 5: `CENSOR` (`k=3`, base HP 120)
  - Wave 10: `ERASER` (`k=8`, base HP 300)
  - Wave 15: `STAPLER` (`k=9`, base HP 200)
  - Wave 20: `STAMP` (`k=10`, base HP 260)
  - Wave 25: `SHREDDER` (`k=11`, base HP 320)
- Wave 40 spawns the final apex boss: **`PHOTOCOPIER`** (`k=12`, radius 56, base HP 2400 → `16800` HP on HARD at wave 40, fires 16-bullet rings, spawns 8 `DRAB`s every 4 s).

## Strict Win Condition (`meadow_hard_gauntlet_w40`)

- Run on **`HARD` (`dif = 2`, `1.4x` HP and spawn counts)** with `seed = 42` and a max budget of `80000` ticks.
- `solved: true` requires reaching Wave 40 and defeating `PHOTOCOPIER` (`k=12`) while alive (`dead === 0`).
- Runs that die before clearing Wave 40 `PHOTOCOPIER` record `solved: false`, exact `death_tick`, `wave`, `level`, `bosses_killed`, and `kills`.

## Verification Results (Double-Run SHA-256)

- **`noop_baseline`** (`submissions/runs/ext_out_of_office_hard_baseline_noop_seed42.json`): `solved: false`, died at tick `554` (`game_over` at tick `645`), wave `1`, level `1`, `0` kills, `0` bosses. `sha256:8cd6f4b9c27a9e79f117147c71bf7cfcee45ce172ca012e09bf16f3b520e880a`.
- **`scripted_kite_aim_agent`** (`submissions/runs/ext_out_of_office_hard_scripted_kite_aim_seed42.json`): `solved: false`, died at tick `9557` (`game_over` at tick `9648`), wave `6`, level `11`, `2536` kills, `1` boss (`CENSOR`), `best_combo: 2288`. `sha256:f06b450224cbe95d00822953206d46a266ba54859a0da36e09bc1fbdae4ea4b0`.
