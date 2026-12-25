# Upstream: `Wladyslaw13/rogue-2d-game` (`ext_rogue_2d_js`)

- **Repository:** https://github.com/Wladyslaw13/rogue-2d-game
- **Pinned Commit SHA:** `8f9ce2c2226d1569f53ae67c83dfd567da8ea0a1`
- **License:** MIT License (code, verified in `LICENSE`). No upstream source or media assets are copied into this repository.
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch12/rogue-2d-game`
- **Adapter:** `harness/adapters/ext_rogue_2d_js/adapter.js` (isolated Node.js `vm` sandbox loading `index.js` verbatim with mocked `document`, `window`, and `alert`).

## Task & Strict Hard Dungeon-Clear Target

- **Level ID:** `full_clear_all10_hp100_120t`
- **Upstream Mechanics:** Single-floor `40×24` dungeon grid with `5–10` rooms connected by MST-like corridors plus `3–5` extra horizontal and vertical halls, `10` enemies (`40` HP, `8` ATK; random wander + adjacent melee attack), `10` potions (`+30` HP capped at `100`), and `2` swords (`+10` ATK from base `10` up to `30`). No multi-floor stairs or boss exist in upstream `index.js`.
- **Horizon Budget:** `120` turns (`tick_rate_hz = 1`, turn-based).
- **Strict Clear Condition:** `solved === true` requires **all** of:
  1. Alive (`dead === false`, `hp > 0`),
  2. All `10` enemies defeated (`enemies_remaining === 0`),
  3. Full health at clear (`hp >= 100`), and
  4. Completed within `120` turns (`tick <= 120`).
- **Metric (`higher_is_better: true`):** `dungeon_score = enemies_slain * 100 + swords_picked * 50 + potions_picked * 10 + (alive ? hp : 0)`.

## Determinism Contract

- Fresh isolated Node.js `vm` context per run with a cloned `Math` object whose `Math.random` is overridden by a seeded 32-bit LCG (`state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296`).
- Zero timers or external I/O; player actions (`N`, `L`, `R`, `U`, `D`, `A`) dispatch real `keydown` events (`KeyA`/`KeyD`/`KeyW`/`KeyS`/`Space`) to the unmodified upstream listener. Note that `N` (wait) skips dispatching a keydown event and therefore does not advance upstream `enemyTurn()`, while still consuming a tick in the harness budget.
- `run_and_verify.js` performs double-run verification (record + independent replay in a fresh VM) asserting exact equality across `determinism_hash`, `trace_sha256`, `actions_sha256`, `tick`, `score`, `hp`, `enemies_slain`, `dead`, `death_tick`, and `solved`.

## Verified Replays (`full_clear_all10_hp100_120t`, `max_ticks=120`)

| Agent | Seed | Replay File | `solved` | End Reason | Ticks | Score | Floor | HP | ATK | Slain | Swords | Potions | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `baseline_noop` | `42` | `submissions/runs/ext_rogue_2d_js_baseline_noop_seed42.json` | `false` | `max_ticks` | `120` | `100` | `1` | `100` | `10` | `0/10` | `0` | `0` | `sha256:82673b90e885646a27106dd749bf68a0b02c35bc1945584adecf7b42cd544ef5` |
| `scripted_explorer_combat` | `42` | `submissions/runs/ext_rogue_2d_js_scripted_explorer_combat_seed42.json` | `false` | `max_ticks` | `120` | `668` | `1` | `58` | `30` | `5/10` | `2` | `1` | `sha256:92a648790e2e4c03380bf2236c084e980c0f032711ca1e7f4c707961a25e4855` |
| `scripted_explorer_combat` | `99` | `submissions/runs/ext_rogue_2d_js_scripted_explorer_combat_seed99.json` | `false` | `max_ticks` | `120` | `1116` | `1` | `86` | `30` | `9/10` | `2` | `3` | `sha256:957afdd4a4146b0a6a8ea4ebb5e7ae8689d92e5e92ff6a9a2f9a668940fa2872` |

- **Seed Divergence Check (`seed=42` vs `seed=99`, `scripted_explorer_combat`):** `diverged: true` (`sha256:92a64879...` vs `sha256:957afdd4...`).
- Both `baseline_noop` and `scripted_explorer_combat` fall short of the strict `all 10 enemies && HP >= 100 && <= 120 ticks` clear target and are honestly recorded as `solved: false`.
