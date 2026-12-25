# Upstream Provenance: `ext_js_koala_tower`

- **Repository**: `Shik3i/KoalaTower` (package name: `flatland-td`, v0.12.2)
- **License**: MIT
- **Commit SHA**: `08d85d2793e939370e3f2fa036f16a4a833adf4d`
- **Core Path**: `src/lib/game/` (pure headless TypeScript simulation; 499/499 upstream game-core tests pass)
- **Bundle**: `core/koala_core.mjs` built via `rolldown` (`node build_core.mjs`) with zero modifications to game rules.

## Action Space & Determinism

`KoalaTower` (`flatland-td`) is an endless single-tower wave-survival defense game ("The Tower"-style): there is no multi-tower placement/sell grid or active ability bar. On a fresh Tier 1 / Front 1 account (`tier1_front1_fresh`, zero workshop/forge/lab/blueprint meta-progression), the player controls in-run Field upgrades via `engine.buyBattleUpgrade(id)` over the 6 unlocked starter upgrades:

- `damage`
- `fireRate`
- `critChance`
- `critMultiplier`
- `maxHp`
- `regen`

(The remaining 10 upgrades require blueprint unlocks from meta-progression.)

### Determinism Notes
- Fixed timestep: `dt = GAME_CONFIG.VERIFIED_STEP_SECONDS` (`1 / 60` s, `tick_rate_hz = 60`).
- Explicit seeded PRNG: `runRng.ts` (Mulberry32) initialized via `runSeed` (`42`, `99`).
- Fixed viewport: `800 x 800` matching upstream `verifiedMode`.
- Upstream `verifiedMode=true` disables `buyBattleUpgrade()` for ranked no-upgrade challenges; the adapter runs with `verifiedMode=false` so in-run upgrade actions execute deterministically.
- Cosmetic `particles`, `screenShake`, and `reducedMotion` are configured to disable `Math.random()` inside `GameEngine.addParticles()`.

## Reproduction

```bash
# 1. Rebuild core bundle (optional, from staged upstream)
node build_core.mjs

# 2. Run baseline + TAS search and double-run verification on seeds 42 and 99
nice -n 10 node solver.mjs

# 3. Verify any replay JSON via double-run SHA-256
node adapter.mjs --verify ../../submissions/runs/ext_js_koala_tower_tier1_front1_fresh_tas_seq_evo_seed42.json
```
