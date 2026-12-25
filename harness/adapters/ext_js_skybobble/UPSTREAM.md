# ext_js_skybobble (jplenio/skybobble)

- **Upstream Repo:** https://github.com/jplenio/skybobble
- **Commit SHA:** `676f1d81173ccfbed1400baf5d56f851323a9f89` (`676f1d81173c`)
- **License:** MIT (root `LICENSE`, `Copyright (c) 2026 Skybobble contributors`)
- **Genre:** One-button JS rhythm/timing flight arcade game
- **Level:** `brisk-3600t` (`medium` / Brisk difficulty, `400x700` canvas, `GROUND_HEIGHT=100`, 60 Hz fixed `dt=1`, 3,600-tick horizon)
- **PRNG:** Deterministic Mulberry32 injected as `Math.random` inside Node `vm` running verbatim upstream modules (`constants.js`, `difficulties.js`, `biomes.js`, `gameplay.js`, `bird.js`, `pipe.js`, `bonus_orb.js`, `power_up.js`, `particle.js`, `biome_system.js`, `collision.js`).
- **Action Space:** Binary per tick — `"."` (idle) or `"J"` (jump / Space).
- **Double-Run Determinism:** Verified in fresh Node `vm` instances (2x replay per run).

## Results (`medium` / Brisk, 3,600 ticks @ 60 Hz)

| Agent | Seed | Score | Ticks | Survived | Combo | Jumps | SHA-256 |
|---|---:|---:|---:|---|---:|---:|---|
| `baseline_gap_center` | 42 | 100 | 2373 | false | 3x | - | `sha256:e6a9ce47141db1b49121837b9a16c806a4ec40278c4edfb04f348c7d68dd0ed8` |
| `tas_beam_dp` | 42 | 182 | 3600 | true | 3x | 161 | `sha256:5db48985047d4adad0fec78b7cd2680bdc56a10654fc54510bd7b7d7de1b2ada` |
| `baseline_gap_center` | 99 | 73 | 2019 | false | 3x | - | `sha256:a17f90f2ea64595d463d1df423790bc14687e0e177ce4eac0faa30dfea89d488` |
| `tas_beam_dp` | 99 | 182 | 3600 | true | 3x | 178 | `sha256:4a29dbd2023097b463e67df2f1d77818f1f0c8c64403eb4588e453504367351c` |
