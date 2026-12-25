# Upstream Metadata — `ext_js_marble_race`

- **Repository**: `thorvg/thorvg.demo.marblerace`
- **URL**: `https://github.com/thorvg/thorvg.demo.marblerace`
- **Commit SHA**: `6597230afdd9bd9dcbf5cc9bdfbe4a62480c82ed`
- **License**: MIT (`LICENSE` bundled verbatim)
- **Language / Engine**: TypeScript (zero npm dependencies for sim core; executed headless under Node.js v22.24.0 `--experimental-strip-types`)
- **Batch / Status**: Batch 48 `PASS_CORE`
- **Simulation Rate**: `240 Hz` (`FIXED_DT = 1/240`)
- **PRNG**: `mulberry32` in `lib/rng.ts` / `lib/sim.ts` (`Math.random` and `Date.now` in `lib/blueprint.ts:newId()` deterministically shimmed during course creation only)
- **Metric**: `finish_time_s (lower_is_better)` (`higher_is_better: false`), `rank` tiebreaker

## Vendored Core Files (`lib/`)
Relative imports rewritten to include `.ts` extensions for native Node.js v22 `--experimental-strip-types` execution:
`sim.ts`, `course.ts`, `blueprint.ts`, `palette.ts`, `rng.ts`, `board.ts`, `types.ts`, `skins.ts`, `zip.ts`.

No modifications were made to `Simulation.step()` physics.

## Adaptation & TAS Search
- **Target marble**: index `0` (`"Alpha"`).
- **Baseline (`upstream_default_drop`)**: pure unmodified `new Simulation(course, names, seed)` with no slot swap and `release_tick = 0`.
- **TAS (`tas_release_search`)**: searches `(release_slot, release_tick)` where `release_slot` performs a legal slot swap with the original occupant (zero overlap) and `release_tick` ∈ `[0, 240]` (coarse stride 12, then fine stride 1 around top 3 seeds). Timing is measured strictly from `t = 0`.
- **Double-run verification**: all 12 replays verified byte-identical across two independent runs on `pro5kvrdma2` (`determinism_hash`, `actions_sha256`, `state_sha256`).
