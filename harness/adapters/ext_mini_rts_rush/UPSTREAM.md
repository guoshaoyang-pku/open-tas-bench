# `ext_mini_rts_rush` — Stronger Scripted Economy + Wave-Push Agent

- **Upstream Repository:** https://github.com/multiplayeragent/mini-rts
- **Pinned Commit SHA:** `321e970832c4ecce8cc477b2dd4115ebb2d04415`
- **Base Adapter (Reused Read-Only):** `harness/adapters/ext_mini_rts/adapter.js`
- **Runner:** `harness/adapters/ext_mini_rts_rush/run_and_verify.js`
- **Level ID:** `seat0_vs_3bots_full_victory`
- **Tick Rate / Budget:** `tick_rate_hz = 60`, `max_ticks = 36000` (600.0 s)
- **Metric (`higher_is_better: true`):** `combat_progress_score = kills * 100 + enemy_hall_damage` (where `enemy_hall_damage = 4500 - enemy_halls_hp`)
- **Strict Victory Condition:** `solved === true` requires `match.ph === "over"`, `match.win === 0`, player Town Hall alive, and all 3 enemy AI bases defeated (`enemy_bases_left === 0`) within `36000` ticks.

## Policy Improvements (`econ_wave_push`)

1. **Faster worker saturation & protection:** Scales to `10` workers (`5` pre-barracks), checks every `15` ticks (`0.25s`), and reserves `50` gold for emergency worker rebuilds when workers drop below `4`.
2. **Dynamic gold/wood rebalancing:** Prevents the baseline's wood bloat (`920w / 29g` at timeout) by throttling wood workers when `wood > 160` and `wood > gold * 1.2` (ending at `208w / 69g` on `seed=42`).
3. **Parallel multi-builder construction:** Assigns up to `2` workers to unfinished sites (build progress scales additively in upstream `mini-rts`), ordering `1st Barracks -> 1st Tower -> 2nd Barracks`.
4. **Archer + Rider production:** Trains `Archer` (range `140`) and `Rider` (`110` HP, speed `108`) continuously across completed Barracks while maintaining `1.5:1` ranged-to-cavalry ratio.
5. **Coordinated attack waves on weakest enemy hall:** Defends home inside `420px` first; otherwise dispatches waves of `6+` idle units (or `2+` reinforcements when `4+` allies are already near the target) at the **lowest-HP live enemy Town Hall** starting at `90s`.

## Verified Replays (`seat0_vs_3bots_full_victory`, `max_ticks=36000`)

| Seed | Agent | Replay File | `solved` | End Reason | Ticks | Score | Kills | Hall Dmg | Bases Left | Player HP | Enemy Halls HP | Actions | Determinism SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `42` | `econ_wave_push` | `submissions/runs/ext_mini_rts_rush_econ_wave_seed42.json` | `false` | `time_limit_loss` | `35999` | `3965` | `21` | `1865` | `2` | `1500` | `2635` | `88` | `sha256:84fff1db88796a7f0e9800e6743f9df3c3f8021a5ec85f0f1c38fb2f5bd5c427` |
| `99` | `econ_wave_push` | `submissions/runs/ext_mini_rts_rush_econ_wave_seed99.json` | `false` | `player_base_destroyed` | `18631` | `3700` | `22` | `1500` | `2` | `0` | `3000` | `175` | `sha256:c2d8041ac0c34183e05649aeed424d5d5d5781db1d2e7951c91d953cd9d46aaf` |

- **Double-run SHA-256 verification:** Passed on both seeds (record + independent replay from recorded action log only in a fresh VM context).
- **Seed divergence:** `diverged: true` between `seed=42` and `seed=99`.
- **vs. `ext_mini_rts/scripted_econ_attack` baseline:**
  - `seed=42`: score `3965` vs `3073` (`+892`), kills `21` vs `18` (`+3`), enemy hall damage `1865` vs `1273` (`+592`), enemy bases left `2` vs `3` (`-1`, eliminated Seat 2 and damaged Seat 3 to `1135` HP).
  - `seed=99`: score `3700` vs `3400` (`+300`), kills `22` vs `19` (`+3`), enemy hall damage `1500` vs `1500`, enemy bases left `2` vs `2` (eliminated Seat 2).
- Both seeds remain honestly recorded as `solved: false` because `2` enemy AI bases remain alive.
