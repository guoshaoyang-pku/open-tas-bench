# `ext_iwanna_deep` — Upstream Audit & Unassisted Hard-Room Probe

Read-only upstream checkout: `/tmp/open-tas-iwanna-ext/aiwana.html/aiwana.html`  
Repo: `omicronrex/aiwana.html`  
Commit SHA: `50de84f318a2b137cb4b4c75445b36d9fa49cb68`  
License: Renex Engine License (copyright 2021 renex)  
Fixed timestep: **50 Hz** (`systemUpdate()`, `interval = 20ms`)  
Strict isolation: writes only inside `harness/adapters/ext_iwanna_deep/` and `submissions/runs/ext_iwanna_deep_*.json`. Existing `ext_iwanna/`, `data/`, `site/`, and upstream source are untouched.

## Upstream Level & Room Inventory Finding

Inspecting the unmodified `aiwana.html` source confirms **there is NO level 2 or subsequent room**:

- `levels.length === 2` (`levels[0]` and `levels[1]`, each 475 chars = 25×19 tiles on an 800×608 canvas):
  - `levels[0]`: title screen (`#` and `%` walls only; no player `p`, no warp `w`, 0 spikes).
  - `levels[1]`: the **only** playable level/room (1 player spawn at tile `(2,4)` / `(80,139)`, 1 warp at tile `(1,17)` / `(32,544)`, 59 spike tiles plus 1 extra `SpikeDown(352,176)` injected by `loadLevel(1)`, 2 moving platforms `~`, 2 save points `s`).
- Warp handler in `Kid.update()`:
  ```js
  if (intersectRect(this, warp, 0, 0)) {
    if (level == levels.length - 1) { finished = 1; } else { loadLevel(++level); }
  }
  ```
  Touching the warp in `level 1` immediately sets `finished = 1` and triggers `alert("clear")`.

Because no `level-2+` room exists upstream, `ext_iwanna_deep` probes **unassisted agents (no hand-coded room waypoints)** across the full `level-1` multi-hazard gauntlet, segmented into 7 sequential logical sectors (`S1_top_corridor` through `S7_left_descent`, plus `S8_warp_clear`).

## Double-Run SHA-256 Verified Probes

All replays start from unmodified `startGame()` at tick 0 on `AiwanaAdapter` (`../ext_iwanna/aiwana_adapter.mjs`, `node:vm`) and pass double-run SHA-256 verification.

| Replay | Agent | Solved | Score | Ticks (50 Hz) | Deaths | Max `(x, y)` | Min Warp Dist | Furthest Sector | Search Ticks | SHA-256 |
|---|---|---|---:|---:|---:|---|---:|---|---:|---|
| `ext_iwanna_deep_baseline_noop.json` | `baseline_noop` | **false** | 0 | 300 | 0 | `(80, 139)` | 412.21 | `S1_top_corridor` | 0 | `sha256:a3f1ae19847089183775425054e3b4784ad15ed224ba8ee03cacaec9c3a498db` |
| `ext_iwanna_deep_reactive_jump.json` | `reactive_jump` | **false** | -693 | 800 | 9 | `(287, 139)` | 412.21 | `S1_top_corridor` | 0 | `sha256:813acb20b2bbf21df18694b638ab2aa580e8bf89eb29bf8d96e9cecaa9f97299` |
| `ext_iwanna_deep_beam_blind_50k.json` | `beam_blind_warp_50k` | **false** | 0 | 12 | 0 | `(80, 139)` | 410.50 | `S1_top_corridor` | 26,010 / 50,000 | `sha256:2048147756caf9f85e3d86431601f03ecb71be0f070f75660938c23315062281` |
| `ext_iwanna_deep_beam_novelty_50k.json` | `beam_novelty_50k` | **false** | 207 | 72 | 0 | `(287, 139)` | 412.21 | `S1_top_corridor` | 50,000 / 50,000 (exhausted) | `sha256:36cb247849caed878cb9dd53d38abe924e8c5e61436782abe38076ddb1d17be6` |

Key observation: without the 27 hand-coded waypoints used by `ext_iwanna/search_clear.mjs`, every lightweight and bounded-budget agent (including 50k-tick Euclidean-to-warp and novelty-guided beam search) fails to leave `S1_top_corridor` (`solved: false`), making unassisted `level-1-full-gauntlet` a genuinely hard, non-saturated benchmark target.

## Reproduce

```bash
node harness/adapters/ext_iwanna_deep/run_and_verify.mjs
python3 scripts/validate_submission.py
```
