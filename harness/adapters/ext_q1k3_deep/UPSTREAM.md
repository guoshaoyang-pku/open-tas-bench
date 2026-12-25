# Upstream Pin & Harness Notes: `ext_q1k3_deep`

- **Upstream Repository**: `phoboslab/q1k3`
- **Pinned Commit**: `8ee934856c3f5de3c584724b9dd554314a911694`
- **License**: MIT (audio synthesizer Sonant-X: zlib)
- **Read-only Source Checkout**: `/tmp/open-tas-external-check/q1k3`
- **Read-only Pre-packed Assets**: `/tmp/q1k3-ext-smoke-build/{l,m}`
- **Reference Runner (read-only)**: `harness/adapters/ext_web/q1k3_runner/q1k3_runner.mjs` (`sha256:531f7f9cf3b62da74a9f88fcb99d75f1c5de3d35ac9ef0ea2b676c4e7d3eb907`)

## Determinism Contract

Both probes run unmodified upstream `phoboslab/q1k3` map `m1` (`game_map_index = 0`) in headless Puppeteer Chromium (`SwiftShader` WebGL) at a virtualized fixed 60 Hz step (`dt = 1000 / 60 ms`), using:

- Seeded Mulberry32 `Math.random()` (`rng_seed = 1362185011` / `0x51314b33`)
- Virtualized `requestAnimationFrame` / `cancelAnimationFrame`
- Virtualized `setTimeout` / `clearTimeout` ordered deterministically by `(dueTimeMs, timerId)`
- Real `input.js` event dispatch (`keydown`/`keyup`/`mousedown`/`mouseup`/`mousemove`)
- Full double-run verification on two fresh Chromium launches:
  - Per-frame simulation state SHA-256 trajectory (`sim_trajectory_hash`) and final state SHA-256 (`sim_final_hash`)
  - WebGL RGBA `readPixels` SHA-256 checkpoints every 120 frames plus frame 1 and final frame (11 checkpoints total)

## Level Exit Win Condition (`m1`)

`entity_trigger_level_t` triggers `game_next_level()` when `vec3_dist(this.p, game_entity_player.p) < 64`, advancing `game_map_index` from `0` to `1`. On `m1`, the exit trigger is at `(1952, 416, 992)` and the player spawns at `(1088, 720, 96)` (`start_dist_to_exit = 1281.2993`).

## Horizon & Results (`1,200` frames / `20.0s` @ 60 Hz)

| Probe | Replay File | Solved | Double-Run Sim / Pixel | Kills (40 start) | HP (100 start) | Shots | `pos_delta` | Dist to Exit (min / final) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `scripted_strafe_shoot_1200` | `submissions/runs/ext_q1k3_deep_scripted_strafe_shoot_1200.json` | `false` | `true` / `true` (`-1` / `-1`) | `0` (`40` alive) | `68` (min `68`) | `20` | `[41.2457, -8, 1107.7689]` | `725.8252` / `899.6592` |
| `reactive_combat_1200` | `submissions/runs/ext_q1k3_deep_reactive_combat_1200.json` | `false` | `true` / `true` (`-1` / `-1`) | `1` (`39` alive) | `96` (min `96`) | `20` | `[243.9991, -24, 659.8771]` | `720.0739` / `720.1077` |

Both probes ran with `0` page errors, `0` console errors, and `0` HTTP errors. Neither cleared `m1`, so both are honestly recorded with `solved: false`.

## Reproducing

```bash
NODE_PATH=/Users/guoshaoyang/.npm/_npx/4b4c857f6efdfb61/node_modules node harness/adapters/ext_q1k3_deep/run_and_verify.mjs
python3 scripts/validate_submission.py
```

## Scope & Isolation

Only files under `harness/adapters/ext_q1k3_deep/` and `submissions/runs/ext_q1k3_deep_*.json` are written. `data/`, `site/`, and `harness/adapters/ext_web/q1k3_runner/` are untouched.
