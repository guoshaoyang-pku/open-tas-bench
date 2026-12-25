# Upstream: `multiplayeragent/mini-rts` (`ext_mini_rts`)

- **Repository:** https://github.com/multiplayeragent/mini-rts
- **Pinned Commit SHA:** `321e970832c4ecce8cc477b2dd4115ebb2d04415`
- **License:** MIT License (code, verified in `LICENSE`). No upstream source or media assets are copied into this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch11/mini-rts`
- **Adapter:** `harness/adapters/ext_mini_rts/adapter.js` (Node.js `vm` sandbox loading the inline `<script>...</script>` block verbatim from `index.html`; offline `localRoom()` path activated automatically with `MP` undefined).

## Task & Strict Hard Victory Target

- **Level ID:** `seat0_vs_3bots_full_victory`
- **Match Setup:** Standard 4-seat skirmish (`1500×1500` map, `startGold=150`, `startWood=100`, `startWorkers=4`, `unitCap=30`, `calmMs=150000`, `matchMs=600000`). Seat `0` is controlled by the player (`"local"`); seats `1`–`3` are controlled by upstream AI bots (Red Baron, Sun Queen, Violet King).
- **Tick Rate & Horizon Budget:** `tick_rate_hz = 60` (`DT_MS = 1000 / 60`), `max_ticks = 36,000` (600.0 s full match).
- **Strict Victory Condition:** `solved === true` requires `match.ph === "over"`, `match.win === 0`, `!match.seats[0].out`, player Town Hall alive, and **all 3 enemy AI bases defeated** (`enemy_bases_left === 0`) within `36,000` ticks. Time-limit wins with surviving enemies do **not** satisfy `solved`.
- **Metric (`higher_is_better: true`):** `combat_progress_score = kills * 100 + enemy_hall_damage` (where `enemy_hall_damage = 4500 - enemy_halls_hp`).

## Determinism Contract

- Fresh isolated Node.js `vm` context per run with a cloned `Math` object whose `Math.random` is overridden by a seeded `mulberry32` PRNG (`seed=42` primary, `seed=99` divergence check).
- Fixed virtual 60 Hz clock driving both `performance.now()` and `Date.now()`.
- `queueMicrotask` is stubbed to a deterministic FIFO queue flushed after initialization and every `requestAnimationFrame` callback so `localRoom()` state updates are strictly synchronous within each tick.
- Full no-op Canvas 2D context stubs (including `createRadialGradient`, `createLinearGradient`, `createPattern`, `roundRect`, `clip`) and minimal DOM / `matchMedia` / `localStorage` mocks; zero wall-clock timers or network I/O.
- Player actions (`train`, `build`, `go`, `stop`) are pushed into `host.cmds` as `["local", cmd]` and validated by the unmodified upstream `applyCmd`.
- `run_and_verify.js` performs double-run verification (record + independent replay from recorded action log only in a fresh VM), asserting exact matches on `determinism_hash`, `score`, `tick`, `kills`, `player_hall_hp`, `enemy_halls_hp`, `enemy_bases_left`, `solved`, and `end_reason`.

## Verified Replays (`seed=42`, `seat0_vs_3bots_full_victory`, `max_ticks=36000`)

| Agent | Replay File | `solved` | End Reason | Ticks | Score | Kills | Player Hall HP | Enemy Halls HP | Bases Left | Units (W/A) | Actions | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `baseline_noop` | `submissions/runs/ext_mini_rts_baseline_noop_seed42.json` | `false` | `player_base_destroyed` | `10767` | `0` | `0` | `0` | `4500` | `3` | `0 (0/0)` | `0` | `sha256:d278f37405841c54500c8bc14807d4529604901d505d4f63497db7e265728443` |
| `scripted_econ_attack` | `submissions/runs/ext_mini_rts_scripted_econ_attack_seed42.json` | `false` | `time_limit_loss` | `35999` | `3073` | `18` | `1500` | `3227` | `3` | `8 (7/1)` | `82` | `sha256:bb4612e9a49c9c391b62a82b4c311bc33f000597ee0444589a50c30a0b01e0da` |

- **Seed Divergence Check (`seed=99`, `scripted_econ_attack`):** `diverged: true` (`sha256:e104b78bbf5b11e859901e3aa4ee02c4de305cd8f225c135f85ba88a60b6797e`), `solved: false`, `end_reason: time_limit_loss`, `tick: 35999`, `score: 3400`, `kills: 19`, `player_hall_hp: 1500`, `enemy_halls_hp: 3000`, `enemy_bases_left: 2`.
- Both agents fall short of the strict full-victory target (`enemy_bases_left === 0`) and are honestly recorded as `solved: false`.
