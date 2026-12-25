# Upstream: `ericmaddox/html-dungeon-crawl` (`ext_html_dungeon_crawl`)

- **Repository:** https://github.com/ericmaddox/html-dungeon-crawl
- **Pinned Commit SHA:** `aa58f6dcbc8c50b2e306b03db708486cf6e1d101`
- **License:** MIT License (code, verified in `LICENSE`). No upstream source or media assets are copied into this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch9/html-dungeon-crawl`
- **Adapter:** `harness/adapters/ext_html_dungeon_crawl/adapter.js` (Node.js `vm` sandbox loading the first `<script>...</script>` block verbatim from `html_dungeon_crawl.html`; trailing duplicate lines 720–723 after `</html>` are ignored).

## Task & Strict Hard Dungeon-Clear Target

- **Level ID:** `floor5_coins50_clear`
- **Dungeon:** Procedurally generated `61×45` recursive-backtracking maze per floor with fog of war (radius `3`), melee/ranged enemies (`15 + floor(level/2)` per floor, ranged probability `min(0.25 + level*0.03, 0.6)`), `3` treasure chests, and `6` potions per floor (potion inventory and bonus ATK reset on each floor transition per upstream `placeEntities`).
- **Horizon Budget:** `1,500` turns (`tick_rate_hz = 1`, turn-based).
- **Strict Clear Condition:** `solved === true` requires **both** reaching **Floor 5+** (`level >= 5`) **and** collecting **`50+` coins** (`coins >= 50`) while alive within `1,500` turns.
- **Metric (`higher_is_better: true`):** `progress_score = 100 * (max_floor - 1) + max_coins`.

## Determinism Contract

- Fresh isolated Node.js `vm` context per run with a cloned `Math` object whose `Math.random` is overridden by a seeded `mulberry32` PRNG (`seed=42` primary, `seed=99` divergence check).
- `document`, `window`, 2D canvas/minimap contexts, `setTimeout`, `requestAnimationFrame`, and `alert` are mocked deterministically with zero timers or external I/O.
- Player actions (`N`, `U`, `D`, `L`, `R`, `P`) dispatch real `keydown` events against the unmodified upstream handler.
- `run_and_verify.js` performs double-run verification (record + independent replay in a fresh VM) asserting exact matches on `determinism_hash`, `trace_sha256`, `progressScore`, `tick`, `level`, `coins`, `hp`, and `deathTick`.

## Verified Replays (`seed=42`, `floor5_coins50_clear`, `max_ticks=1500`)

| Agent | Replay File | `solved` | End Reason | Ticks | Score | Max Floor | Coins | HP | Slain | Chests | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `baseline_noop` | `submissions/runs/ext_html_dungeon_crawl_baseline_noop_seed42.json` | `false` | `max_ticks` | `1500` | `0` | `1` | `0` | `12` | `0` | `0` | `sha256:a0a1a2262d2257cdcbe7d1142fa357b0d6b1c67874bce3c82a6176ef8f3bbd46` |
| `scripted_fog_explorer` | `submissions/runs/ext_html_dungeon_crawl_scripted_fog_explorer_seed42.json` | `false` | `max_ticks` | `1500` | `328` | `4` | `28` | `12` | `11` | `4` | `sha256:070ab3c3b7395994cd01ed4a3dd39edea56d3b6b0c378149b2118efdaef118fa` |

- **Seed Divergence Check (`seed=99`, `scripted_fog_explorer`):** `diverged: true` (`sha256:401752f8464fa67a3f32e22da4eeda216ae50e3e9f1689a72204a1e782c54d0c`), `solved: false`, `max_level: 2`, `coins: 0`, `hp: 6`, `atk: 4`, `enemies_slain: 13`, `chests_opened: 3`, dungeon `"Grave within Withered Grace"`.
- Both agents fall short of the strict `level >= 5 && coins >= 50` clear target and are honestly recorded as `solved: false`.
