# ext_js_slotcarsim

- **Upstream Repo:** https://github.com/cschweda/slotcarsim
- **Pinned Commit SHA:** `a92a13b837835f26bb9b06623c7a4cb1b0f93dcd`
- **License:** MIT (`LICENSE` verified)
- **Simulation:** 120 Hz fixed-`dt` (`1/120` s) deterministic slot-car physics (`src/sim/world.ts`, `src/sim/car/`, `src/sim/track/`, `src/sim/rng.ts`) with read-only replay buffer/playback (`src/game/replay.ts`). Zero `Math.random`/wall-clock coupling in `src/sim/` and `src/game/` (enforced by upstream `src/sim/purity.test.ts`).
- **Configuration:** Inner lane (`lane: 0`), `authentic` grip (`gripSoft = 8`, `gripHard = 11`, `deslotDwell = 0.04` s / 5 ticks), `seed = 1`, 3 laps from standing start across all 3 built-in tracks (`oval`, `figure8`, `daytonaSweep`).
- **Adapter & Solver:**
  - `adapter.mjs`: Headless ES module wrapper using Node v22 `module.stripTypeScriptTypes` to compile upstream `src/config/`, `src/sim/`, and `src/game/replay.ts` into a temp directory, driving `createSim()`, `createReplayBuffer()`, and `createReplayPlayback()` directly. Double-run SHA-256 hashes cover quantized actions, full per-tick state trajectories, and `lap`/`deslot`/`reslot` events.
  - `solve.mjs`: Compares upstream `AiDriver` (`difficulty: 1.0`) baseline against a two-stage time-optimal braking/throttle MPC + wide beam (`beamWidth=48`, `chunk=3`) + coordinate-descent local trajectory optimizer enforcing 0 deslots via exact full-brake escape checks and exploiting the 4-tick `deslotDwell` envelope (`max_hard_ticks = 4`).
- **Verified 3-Lap Results (0 deslots, double-run SHA-256 matched):**
  - `oval`: 635t (5.291667s) -> 541t (4.508333s), best lap 1.745561s -> 1.468024s (-94t, 14.803% faster)
  - `figure8`: 709t (5.908333s) -> 637t (5.308333s), best lap 1.943834s -> 1.726180s (-72t, 10.155% faster)
  - `daytonaSweep`: 641t (5.341667s) -> 575t (4.791667s), best lap 1.754194s -> 1.560324s (-66t, 10.296% faster)
