# ext_js_driftlight

- Upstream: `idocohenman-del/driftlight`
- Commit SHA: `01b4e8ed3918797b2dc90cc67e5f35b9c6d12e4e`
- License: MIT
- Engine: Pure headless JS fixed-step 120 Hz simulation (`src/sim.js`, 0 RNG, 0 clock)
- Mode: Pure TRUE-TAS (6-bit rising-edge keyboard input, read-only upstream `src/sim.js`)

## Baseline vs Speedrun Beam-Search TAS (9/9, 0 deaths)

- Baseline (`tests/autoplay-node.js` / `tests/solutions.json`, macro=12): **3921 wall ticks** (3857 sim-time ticks, 64 dash-freeze ticks), 0 deaths
- TAS optimizer (beam search + peephole refinement, 6-bit rising-edge): **2908 wall ticks** (2852 sim-time ticks, 56 dash-freeze ticks), 0 deaths
- Shaved: **1013 wall ticks (25.84%)** / **1005 sim-time ticks (26.06%)**
- Combined SHA-256: `sha256:81bcd827eab9c7001cfa5987a548b7683b8118321b83fa879836fb2a7fc685c6`
