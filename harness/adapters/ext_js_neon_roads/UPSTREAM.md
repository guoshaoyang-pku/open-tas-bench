# ext_js_neon_roads

- **Upstream repo**: `abhas9/neon-roads`
- **License**: MIT
- **Pinned commit SHA**: `42d689d5a437` (`42d689d5a43718df8d918b98464db1479e31149a`)
- **Source files driven directly** (bundled via upstream `rolldown v1.2.8` into `neon_roads_engine.mjs`, zero physics port, zero DOM/Three.js):
  - `src/sim/constants.ts`, `src/sim/types.ts`, `src/sim/collision.ts`, `src/sim/ship.ts`, `src/sim/replay.ts`, `src/sim/solver.ts`
  - `src/levels/worlds.ts`, `src/levels/format.ts`, `src/levels/pars.json`, `src/levels/roads/*.ts`
- **Upstream test suite**: 5/5 test files (63/63 tests) passing via `vitest run`.
- **Fixed timestep**: `120 Hz` (`SIM_HZ = 120`, `DT = 1 / 120`), `jumpAssist: false`.
- **Determinism**: Zero RNG in `src/sim/`; quantized inputs (`Q = 31` for steer/throttle + boolean jump), double-run SHA-256 verified over full action array (`actions_sha256`) and canonical final state (`determinism_hash`), plus upstream `InputTape` encode/decode round-trip check (`tape_roundtrip_ok: true`).
- **Representative levels**:
  - `w1r1` ("First Light", 404 rows, gravity 500, 0 boost tiles, par 20.38s)
  - `w4r2` ("Slipstream", 283 rows, gravity 500, 316 boost / 42 sticky / 36 blocks, par 12.72s)
  - `w10r3` ("Neon Heart", 338 rows, gravity 500, 82 burning / 4 supply / 70 boost / 42 sticky / 142 slippery / 282 blocks / 62 tunnels, par 16.61s)
- **Action encoding**: `s:t:j` per 120 Hz tick (`s,t` quantized integers in `-31..31`, `j` in `0|1`).
- **Metric**: `ticks` (`higher_is_better: false`), fastest 0-death clear.
