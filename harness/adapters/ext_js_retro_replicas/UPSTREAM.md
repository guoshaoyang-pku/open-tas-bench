# ext_js_retro_replicas

- **Upstream Repository**: https://github.com/BiosSystem/retro-game-replicas
- **Commit SHA**: `9fb908cd2448e809b28f1d5639b0a383cc4c09b0`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 BiosSystem Open Source Community)
- **Batch**: Batch 45 (`external_smoke_batch45.json`, rank 3)
- **Adapted Non-Snake Replicas**:
  1. `breakout` — Neon Breaker (`src/games/breakout/BreakoutSystems.ts`, `src/games/breakout/NeonBreakoutScene.ts`)
  2. `frogger` — Froggie Crosser (`src/scenes/FroggerScene.ts`; 0 RNG calls upstream)
  3. `tetris` — Pulse Stack (`src/scenes/TetrisScene.ts`; single `Phaser.Math.Between` call replaced with seeded Mulberry32)
- **Excluded**: `SnakeScene.ts` (strictly excluded per open-tas-bench policy).
- **Tick Rate**: 60 Hz fixed-step deterministic simulation.
- **Verification**: 16/16 runs double-run verified on `pro5kvrdma2` (Node v22.24.0, `nice -n 10`, zero GPU).
