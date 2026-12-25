# Upstream Provenance: `donth77/vibez.surf`

- **Repository**: https://github.com/donth77/vibez.surf
- **License**: MIT
- **Commit SHA**: `4dd7af691aef95b394b40d97b2769d0b93919745` (`4dd7af691aef`)
- **Genre**: Rhythm spline-track surf arcade (TypeScript / Three.js)
- **Bundle**: `upstream_bundle.mjs` (461 KB, built via `esbuild` from unmodified upstream `src/audio/fft.ts`, `src/audio/audioAnalysis.ts`, `src/points/pointsManager.ts`, `src/blocks/collisionSweep.ts`, `src/blocks/blocksManager.ts`, and `src/track/trackGenerator.ts`).

## Fidelity & Unaltered Physics
- Fixed tick rate: `60 Hz` (`dt = 1/60 s`).
- Audio pipeline: `FFT_WINDOW_SIZE = 4096`, `SAMPLE_RATE = 44100`, `CHANNELS = 2`, low beats `20 Hz` (threshold `0.1`, skip `0.5 s`), high beats `7500 Hz` (threshold `0.025`, skip `0.5 s`).
- Steering (`PlayerController`): `KEYBOARD_LATERAL_PER_SEC = 14`, `maxInputOffset = 5`, discrete actions `L` / `N` / `R`.
- Collision (`BlockCollisionSweep`): `PICK_SPHERE_RADIUS = 0.6`, `blockHalfZ = 0.375`, `pickThreshold = 0.975`, `windowBefore = 0.0003`, `windowAfter = 0.0003`.
- Scoring (`PointsManager`): unaltered `+currentInc` (`min(200, inc + 4)`) and miss penalty (`max(0, pts - 200)`, `inc = max(1, inc - 50)` + odd bump).
- Tracks: 3 deterministic seeded synthetic tracks (`neon_cruise_120bpm`, `pulse_sprint_150bpm`, `cyber_rush_180bpm`, 30 s each) × 2 seeds (`42`, `99`).
