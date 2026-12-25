# `ext_retro_3d_tas` — Deterministic Waypoint/Jump-Planning TAS Agent

- **Base Adapter (read-only):** `harness/adapters/ext_retro_3d/adapter.mjs`
- **Upstream Repository:** https://github.com/Sourdface/example-retro-3d
- **Pinned Commit SHA:** `42542436a6e7a135725e159adb4c6e6032dce976` (MIT License)
- **Target Level:** `retro3d_tower_full_clear_10coins_no_fall`
- **Clear Rule:** Grounded on tower goal zone (`x in [24, 28], z in [8, 16], y_bottom ≈ 14`), `>= 10/12` coins collected, zero OOB falls, within `900` ticks (15 s @ 60 Hz).
- **Agent ID:** `ext_retro_3d_tas_waypoint_planner`

## Design

- Imports `createRetro3DEnv` and constants directly from `../ext_retro_3d/adapter.mjs` without modifying `ext_retro_3d/`.
- Groups active coins dynamically by platform tier (`floor`, `plat3`, `plat2`, `plat1`, `high_left`, `goal`) rather than hardcoding seeded coin coordinates.
- Executes a deterministic multi-tier route:
  1. Floor coin 0 (`x<13, z>6`) with jump
  2. Climb Platform 3 (`x in [10,14], z in [0,8], y_stand=11`) and sweep its coins
  3. Jump to Platform 2 (`x in [14,18], z in [0,3], y_stand=7`) and sweep its coins
  4. Jump to Platform 1 (`x in [8,12], z in [0,3], y_stand=3`) and sweep its coins
  5. Jump left off Platform 1 to grab the high-left coin (`x<7.5, y<5.5`) and drop to the floor
  6. Sweep remaining floor coins (nearest-first with jump on arrival)
  7. Approach and jump onto the Goal Tower deck (`x in [24,28], z in [8,16], y_stand=11`)
- Respects the upstream 1-tick `Input.update()` `justPressed` lag by holding `A` for 22 ticks per full jump (max jump height `4.75`, avoiding `vyAirbrake`) followed by a 2-tick release cooldown.
- Terminates immediately once `state.solved || state.fellOutOfBounds` (identical stop condition to `ext_retro_3d/run_and_verify.mjs`).

## Verified Results (60 Hz, Double-Run SHA-256 Verified)

| Seed | Replay File | Solved | Score | Coins | Reached Goal | Ticks | Max Alt (`y`) | SHA-256 |
|---:|---|:---:|---:|---:|:---:|---:|---:|---|
| `42` | `submissions/runs/ext_retro_3d_tas_seed42.json` | `true` | `1600` | `11/12` | `true` (tick `485`) | `485` | `1` | `sha256:f34589ccfe7189c1831fe7d99725c6319e5a75c074a4c83b395c21f2a2becaff` |
| `99` | `submissions/runs/ext_retro_3d_tas_seed99.json` | `true` | `1500` | `10/12` | `true` (tick `478`) | `478` | `1` | `sha256:a68d0080efc2f9861eccadebc8ebb97e0fb41da8ad2f6153f464a42db9ce77b2` |

- **Baseline Comparison (`scripted_jump_run`):** `seed=42` hit goal at tick `196` with `6/12` coins (`score=1100`, `solved=false`); `seed=99` collected `7/12` coins.
- **Seed Divergence:** `true` (`seed=42` and `seed=99` produce distinct hashes, tick counts, and coin counts).

## Reproduce

```bash
node --experimental-vm-modules harness/adapters/ext_retro_3d_tas/run_and_verify.mjs
python3 scripts/validate_submission.py
```
