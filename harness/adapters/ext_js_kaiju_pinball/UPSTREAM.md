# Upstream Metadata: `ext_js_kaiju_pinball`

- **Repository**: `jimmerioles/kaiju-pinball`
- **Commit SHA**: `76491090c53f9d4c23bdbe319b4784d79333a3d2`
- **License**: MIT (`LICENSE`)
- **Language / Engine**: TypeScript, Three.js (rendering only), custom 120 Hz fixed-timestep arcade physics
- **Upstream Screening**: Batch 43 #2 (`PASS_CORE`, 32/32 Vitest tests passed)
- **Simulation Core**: `src/game/{config,rng,collision,flippers,city,game}.ts`
- **Tick Rate**: `120 Hz` (`FIXED_STEP = 1 / 120`), 90 s run cap (`10,800` ticks), 3 balls, 5 s ball-save on launch

## Determinism & RNG Routing

All gameplay randomness is routed through the upstream deterministic `makeRng()` (FNV-1a hash + `mulberry32`):

1. **City generation (`city.ts`)**: `cityRng = makeRng(String(seed))`, preserving the exact RNG call order across grid cells, block positions, kinds (`fragile` / `solid` / `bumper`), heights, footprints, palette + `offsetHSL` draws, and bumper cap colors.
2. **Gameplay (`game.ts`)**: `gameRng = makeRng(`${seed}:gameplay`)` replaces all gameplay `Math.random()` calls:
   - `launchBall()` (lines 569, 572): ball launch `startX` and `startVx`
   - `collideWithBlock()` (lines 404, 405): bounce jitter `vx`, `vz`
   - `scheduleChain()` (line 480): chain collapse delay `0.04 + gameRng() * 0.1`
3. **Omitted visual/audio-only RNG**: `effects.ts` particles, `city.ts` canvas texture noise (lines 828–831), `game.ts` audio pitch (line 415), and camera shake (lines 710–717) have zero effect on simulation state.

## Action Encoding

Each element of `actions` is a 120 Hz tick bitmask (`0..15`):
- bit 0 (`1`): steer left (`steer = -1`)
- bit 1 (`2`): steer right (`steer = +1`)
- bit 2 (`4`): fire left flipper
- bit 3 (`8`): fire right flipper

## Verification

- `adapter.mjs --verify <replay.json>` runs the replay twice from scratch and asserts identical `final_score` and `determinism_hash`.
- Note: Upstream `flippers.ts` line 139 computes `boost = Math.max(0, Math.min(18, this.angularSpeed * 0.65))` for both flippers; this behavior is preserved faithfully.
