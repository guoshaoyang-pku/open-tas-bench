# Upstream Provenance: `ext_js_golf_2d_demo`

- **Repository**: `https://github.com/Gryczka/cloudflare-multiplayer-2d-golf-demo`
- **Commit SHA**: `073ebcb314f0bd758b4557ebc11802a96f5d6b76` (`073ebcb3`)
- **Commit Date**: `2026-09-03 14:38:08 +0200`
- **Commit Message**: `Refresh architecture diagram`
- **License**: MIT (`Copyright (c) 2026 Patrick Gryczka`)
- **Language / Engine**: TypeScript (pure 2D physics simulator, zero runtime dependencies)
- **Genre**: Deterministic continuous-input 2D arcade golf
- **Batch Screen**: Batch 44 #4 (`PASS_CORE`, 10/10 upstream tests passed)

## Determinism & Headless Bundling

- Gameplay modules (`src/game/courses.ts`, `src/game/hazards.ts`, `src/game/physics.ts`, `src/game/scoring.ts`) contain zero `Math.random()`, `Date.now()`, or `performance.now()` calls.
- `core/golf_2d_core.mjs` (13.3 KB) is generated verbatim from upstream TypeScript via `build_core.mjs` using Node.js v22.24.0 `stripTypeScriptTypes`.
- Fixed physics timestep: `60 Hz` (`DT = 1/60`, `MAX_STEPS = 480` per shot, `BOUNCE = 0.72`, `CUP_CAPTURE_SPEED = 260`, `MIN_SHOT_SPEED = 130`, `MAX_SHOT_SPEED = 970`).
- Upstream physics unit tests (determinism, water penalty + reset, cup capture) were verified directly against `core/golf_2d_core.mjs`.

## Action Encoding & Objective

- Continuous-input shot objects: `{ "angle": number, "power": number }` (`power` clamped to `[0, 1]`).
- Course: `edge-links` (*Durable Links*, 3 holes, total par 9):
  - `edge-links-1` (*Straight Through Cache*, par 2, pickup 7)
  - `edge-links-2` (*Dogleg Durable*, par 3, pickup 8)
  - `edge-links-3` (*Workers Bunker Run*, par 4, pickup 9)
  - `edge-links-course` (full 3-hole course, auto-advancing on sink or pickup)
- Metric: `strokes` (`higher_is_better: false`), including water hazard `penaltyStrokes`.
- Baseline agent (`baseline_aim_cup`): direct-line greedy aiming (`atan2(cup.y - y, cup.x - x)`, `power = clamp(dist / 700, 0.05, 0.85)`).
- TAS agent (`tas_search_v1`): dense grid + beam + local refinement over `(angle, power)`. On `edge-links-3`, an additional 1,440,000-shot single-stroke sweep (`7200 x 200`) found no hole-in-one (minimum distance `125.65 px`).
