# Upstream: `jubelcassio/js13kGames-Entry` (`ext_bsp_roguelike`)

- **Repository:** https://github.com/jubelcassio/js13kGames-Entry
- **Pinned Commit SHA:** `efdc2aff1faec568ed4d9df57b2507803d839f84` (`efdc2aff1fae`)
- **License:** MIT License (verified in `LICENSE.md`). No upstream source or media assets are copied into this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch13/js13kGames-Entry`
- **Adapter:** `harness/adapters/ext_bsp_roguelike/adapter.js` (isolated Node.js `vm` sandbox loading the unmodified upstream scripts in `index.html` order: `util.js`, `messages.js`, `terminal.js`, `entities.js`, `BSP.js`, `items.js`, `dungeon.js`, `scenes.js`, `main.js`).

## Task & Strict Hard Dungeon-Clear Target

- **Level ID:** `floor5_kills15_lat180`
- **Dungeon:** Procedurally generated `40×40` BSP dungeon per floor (`maxLeafSize=10`) with fog of war (`PLAYER_VISION = 5`), locked rooms behind `firewall` doors (`password` keys), traps (`damage`, `stun`, `poison`), programs (`Maintenance`, `Backup`, `Denial_Of_Service`, `Scavenger`, `Linter`, `Multithread`, `Redundancy`), terminal scripts (`Scan`, `Refresh`, `Reconnect`, `Glitch`, `Ping`, `Hack`, `AV`), and escalating enemy classes (`common`, `tough`, `glass`, `poison`, `explosive`, `vampire`).
- **Health Mechanic:** `latency` starts at `80` (lower is healthier); player disconnects (`GAME_OVER`) when `latency > 400`.
- **Horizon Budget:** `1,500` turns (`tick_rate_hz = 1`, turn-based).
- **Strict Clear Condition:** `solved === true` requires **all three**: reaching **Floor 5+** (`level >= 5`), defeating **`15+` enemies** (`enemies_slain >= 15`), **and** finishing with **`latency <= 180`** while alive within `1,500` turns.
- **Metric (`higher_is_better: true`):** `progress_score = 100 * (max_level - 1) + 10 * enemies_slain`.

## Determinism Contract

- Fresh isolated Node.js `vm` context per run with a cloned `Math` object whose `Math.random` is overridden by a seeded `mulberry32` PRNG (`seed=42` primary, `seed=99` divergence check).
- `document`, `canvas`, 2D canvas context, `terminal-window`, `terminal-input`, `setInterval`, `clearInterval`, `setTimeout`, and `clearTimeout` are mocked deterministically with zero real timers or external I/O.
- Simulation enters Floor 1 by clicking the upstream `MenuScene` `NEW GAME` button, then dispatches real `keydown`/`keyup` events (`U`/`D`/`L`/`R`, arrow keyCodes `38`/`40`/`37`/`39`) and terminal commands (`CMD:<cmd>` via `Enter`) into the unmodified upstream handlers.
- `run_and_verify.js` performs double-run verification (record + independent replay in a fresh VM) asserting exact matches on `determinism_hash`, `trace_sha256`, `progressScore`, `tick`, `level`, `latency`, `enemiesSlain`, and `deathTick`.

## Verified Replays (`floor5_kills15_lat180`, `max_ticks=1500`)

| Agent | Seed | Replay File | `solved` | End Reason | Ticks | Score | Max Floor | Final Latency | Kills | Items | Installed Programs | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `baseline_noop` | `42` | `submissions/runs/ext_bsp_roguelike_baseline_noop_seed42.json` | `false` | `max_ticks` | `1500` | `0` | `1` | `80` | `0` | `0` | `[]` | `sha256:17834beab3cab4f5c6f9f18d94a2593806a000382c8456433b5269e992a95764` |
| `scripted_bsp_explorer` | `42` | `submissions/runs/ext_bsp_roguelike_scripted_bsp_explorer_seed42.json` | `false` | `death` | `418` | `70` | `1` | `410` | `7` | `0` | `[]` | `sha256:dc086bc9dd7577d1f274a56b2997268a8399e7705c8e9c8c081a20cae82d5615` |
| `scripted_bsp_explorer` | `99` | `submissions/runs/ext_bsp_roguelike_scripted_bsp_explorer_seed99.json` | `false` | `max_ticks` | `1500` | `130` | `2` | `248` | `3` | `6` | `["Multithread", "Denial_Of_Service"]` | `sha256:c810e442412f5c8e34f08963cfdc6477e38ebcf3b4ac79094e66901a9cd88e98` |

- **Seed Divergence Check (`seed=42` vs `seed=99`, `scripted_bsp_explorer`):** `diverged: true` (`sha256:dc086bc9...` vs `sha256:c810e442...`).
- All runs fall short of the strict `level >= 5 && kills >= 15 && latency <= 180` target and are honestly recorded as `solved: false`.
