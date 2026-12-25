# External JS/TS/Web `I Wanna / IWBTG` Engine Probe (`ext_iwanna`)

Read-only clone directory: `/tmp/open-tas-iwanna-ext/`  
Host probed: `Mac.lan` (`node v26.3.0`, `npm 11.16.0`; no `rustc`/`cargo`, no `godot`).  
Strict isolation: All code and docs live under `harness/adapters/ext_iwanna/`; verified replays live under `submissions/runs/ext_iwanna_*.json`.

## Summary

| Repo | Commit SHA | License | Node Parse / Build | Headless Feasibility | Status |
|---|---|---|---|---|---|
| `omicronrex/aiwana.html` | `50de84f318a2b137cb4b4c75445b36d9fa49cb68` | Renex Engine License (`NOASSERTION`, copyright 2021 renex) | PASS (inline `<script>` compiles directly in `node:vm`, no build) | **Clean 50 Hz fixed step** (`systemUpdate()`, `interval = 20ms`), self-contained base64 assets | **Adapted & double-run SHA-256 verified** |
| `PGgamer2/IWBTG.ts` | `79859181eca72d7f2c40ab1872a2d13c40374147` | **CC-BY-NC-4.0** (full LICENSE text present; previously `NOASSERTION`) | PASS (`node --check src-js/bundle.js`) | Blocked: variable-`dt` `requestAnimationFrame` loop, DOM/layout coupling, incomplete game (`new TestLevel() //TODO`) | **Blocked (not adapted)** |
| `horizonzzzz/iwanna-gm8-web-engine` | `7b73aaa609afb82ff6dc530504b12fcf3d5e7597` | **MIT** | N/A (no prebuilt `.wasm`; `sync-wasm.mjs` requires `target/wasm32-unknown-unknown/release/iwm_runtime_web.wasm`) | Blocked: requires `cargo`/`rustc` to build WASM runtime and GM8 `.exe`/`.zip` packages | **Blocked (missing toolchain)** |

## Adapted Engine: `omicronrex/aiwana.html`

- **Adapter:** `harness/adapters/ext_iwanna/aiwana_adapter.mjs`
  - Loads the **unmodified** upstream `/tmp/open-tas-iwanna-ext/aiwana.html/aiwana.html` inline `<script>` inside `node:vm`.
  - Stubs minimal DOM/Canvas/Audio/`localStorage`/`window`/`navigator`/`Date` APIs and neutralizes `setTimeout` so ticks advance synchronously via `systemUpdate()` at exact fixed **50 Hz**.
  - Overrides `Math.random()` with a seeded Mulberry32 PRNG (upstream only calls `Math.random()` for cosmetic `Blood` particles on death).
  - Supports compact action strings (`""`, `"L"`, `"R"`, `"J"`, `"Z"`, `"LJ"`, `"RJ"`, `"RESET"`, etc.).
- **Driver:** `harness/adapters/ext_iwanna/run_aiwana.mjs`
  - Runs each replay twice from a fresh VM and asserts identical SHA-256 hash over `(actions, final_state)`.
  - Writes schema-valid outputs matching `harness/schema/replay.schema.json`.

### Verified Double-Run Replays (`submissions/runs/`)

| Replay | Agent | Ticks (50 Hz) | Score (`progress_score`) | Deaths | Cleared | Final `(x, y)` | Determinism Hash |
|---|---|---:|---:|---:|---|---|---|
| `ext_iwanna_aiwana_level1_baseline.json` | `baseline_hold_right` | 200 | 133 | 0 | false | `(213, 139)` | `sha256:43540acd17f5204c0816db801419d8fc7cc7f9e8e3a80cbcac3a9d75d48d35d1` |
| `ext_iwanna_aiwana_level1_reactive_agent.json` | `reactive_jump_agent` | 250 | 110 | 1 | false | `(290, 88.00000000000009)` | `sha256:9e18dfce8724c3768597f7488fd58f9b31757c4b90b4641dd71bf0092af8f76a` |

Note: `reactive_jump_agent` intentionally exercises jump, jump-cancel, double-jump, and deterministic death/blood particle paths (1 death reduces its `progress_score = max(0, round(x - 80)) - 100 * deaths` below the cautious wall-stopped baseline).

## Blockers for Other Candidates

### `PGgamer2/IWBTG.ts`
1. **Incomplete gameplay:** Upstream README notes only move/jump/shoot/die are implemented; `Game.loadSave()` hardcodes `new TestLevel() //TODO` with no level-clear/goal loop.
2. **Tight DOM coupling:** `Game.update()` reads `document.body.offsetWidth`/`offsetHeight`, `document.getElementById("discrete-scale-checkbox").checked`, and draws to a 2D canvas context with `desynchronized`/`alpha` options.
3. **Variable timestep:** Uses `requestAnimationFrame` with `dt = (timestamp - lastTimestamp) / 1000` driven by `performance.now()`.
4. **License:** Full `LICENSE` file is **CC-BY-NC-4.0** (non-commercial restriction).

### `horizonzzzz/iwanna-gm8-web-engine`
1. **Missing toolchain:** Host does not have `rustc`/`cargo` to compile `crates/iwm-runtime-web` to `wasm32-unknown-unknown`.
2. **No prebuilt artifacts:** `runtime/public/wasm/` and `runtime/public/packages/` contain only `.gitkeep`.
3. **External game package input required:** Designed to parse user-supplied GM8 `.exe`/`.zip` games via the Rust `iwm-detector` / `iwm-parser` pipeline into `runtime-v1` packages.

## Reproduce

```bash
node harness/adapters/ext_iwanna/run_aiwana.mjs
python3 scripts/validate_submission.py \
  submissions/runs/ext_iwanna_aiwana_level1_baseline.json \
  submissions/runs/ext_iwanna_aiwana_level1_reactive_agent.json
```
