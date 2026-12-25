# Upstream: `js13kGames/only-one` (`ext_only_one_hard`)

- **Repository:** https://github.com/js13kGames/only-one
- **Pinned Commit SHA:** `93fa08f5f725388f57a27f762704d524fc017969`
- **License:** MIT (Copyright (c) 2023 Cemal Gönültaş)
- **Reused Adapter (Read-Only):** `harness/adapters/ext_only_one/adapter.js`
- **Upstream Bundle Reused Read-Only:** `/tmp/open-tas-ext-batch8/only-one/game.min.js`

## Strict Hard Clear Condition (`ext_only_one_hard`)

In upstream `js13kGames/only-one`, the full campaign consists of **5 escalating levels** (48 total enemies):
- Level 1: 3 enemies (3s spawn, 0% archers)
- Level 2: 5 enemies (2s spawn, 0% archers)
- Level 3: 5 enemies (2s spawn, 30% archers)
- Level 4: 15 enemies (2s spawn, 40% archers)
- Level 5: 20 enemies (1s spawn, 50% archers)

`ext_only_one_hard` enforces a **strict flawless full-run clear** (`level_id: "full_run_5_levels_no_hit_48_kills"`):
- `levels_cleared === 5` (`level >= 5`)
- `kills === 48` (all 48 enemies defeated)
- `damage_taken === 0` (`hp === 3`, zero hits taken)
- `ticks <= 10800` (180 seconds @ 60 Hz strict budget)

Episodes still run until victory, death (`hp <= 0`), or tick budget so that honest survival telemetry (`kills`, `levels_cleared`, `final_level_reached`, `first_hit_tick`, `death_tick`) is recorded alongside the strict `solved` verdict.

## Verification Protocol

- Seed `42`: `baseline_noop` and `scripted_combat_evasion` are each executed twice and verified for identical SHA-256 hashes and identical metrics.
- Seed `99`: distinctness check verifying that the different PRNG seed produces a distinct `determinism_hash` (and distinct action/outcome trace) for both policies.
- Replays are written strictly to `submissions/runs/ext_only_one_hard_*.json` and validated with `python3 scripts/validate_submission.py`.
