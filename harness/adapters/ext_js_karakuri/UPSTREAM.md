# Upstream Provenance — `ext_js_karakuri`

- **Repository:** `https://github.com/johnmorrisdotca/karakuri`
- **Commit SHA:** `be2671728b5e6df05ecdb7818bbe85dd070dee18` (`be26717`)
- **License:** MIT (`LICENSE` copied verbatim)
- **Language / Runtime:** TypeScript (native Node.js `v22.24.0` strip-types import, zero external dependencies)
- **Determinism:** Zero `Math.random`, zero clock reads in core simulation modules (`physics/{bodies,fluid,geometry,rope}.ts`, `rope-cut.ts`, `pin-rescue.ts`). Fixed timestep `STEP = 1/60` s (`60 Hz`). Canonical state vectors exported via `ropeNumbers(game)` and `pinNumbers(game)`.

## Adapted Scenarios (2 games × 4 levels = 8 scenarios)

1. **Rope Cut** (`rope-cut.ts` + `rope-cut.levels.ts`) — Verlet pendulum physics, frame-exact multi-rope cut timing:
   - `rope_cut_l2`: 2 ropes, swing into catch basket
   - `rope_cut_l3`: 3 ropes + vertical wall, swing behind wall into basket
   - `rope_cut_l4`: 2 ropes, swing across to button on ledge
   - `rope_cut_l5`: 3 ropes + wall + high button on left
2. **Pin Rescue** (`pin-rescue.ts` + `pin-rescue.levels.ts`) — particle fluid (water/lava/crust) physics, timed pin pull sequencing:
   - `pin_rescue_l2`: lava pit floor, water sets crust before hero drops
   - `pin_rescue_l3`: gold rescue with water/lava crust
   - `pin_rescue_l4`: two-step shaft with 4 pins
   - `pin_rescue_l5`: angled ramp + lava pit with 4 pins

## Benchmark Protocol

- **Baseline (`baseline_authored`):** Upstream authored reference plan (`ROPE_CUT_LEVELS[i].solution` exact cut schedule; `playPulls(level, PIN_RESCUE_LEVELS[i].solution)` sequential wait-until-still pulls).
- **TAS (`tas_timing_search`):** Fixed-step action/timing search on `pro5kvrdma2` (`nice -n 10`, zero GPU) minimizing exact ticks to clear at `60 Hz`:
  - Rope Cut: coordinate + grid timing search over `(at, link)` cuts (plus earlier/later windows and cut-order variants).
  - Pin Rescue: timed pull-order search overlapping water/lava pouring with hero/gold drop before crust settles (still strictly respecting win/loss physics).
- **Verification:** 100% double-run determinism check comparing `actions_sha256`, `state_sha256`, `determinism_hash`, `final_score`, `frames_or_moves`, and `solved`.
