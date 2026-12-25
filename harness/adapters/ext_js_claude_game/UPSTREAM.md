# Upstream: `mdkess/claude-game`

- **Repository**: https://github.com/mdkess/claude-game
- **Commit**: `8b02fe3d` (Batch 37)
- **License**: MIT
- **Engine**: TypeScript tower defense (`GameCore.ts` / `HeadlessGame.ts`, fixed-timestep `1/60s` = 60 Hz)
- **Upstream rules modified?**: No — `HeadlessGame` is bundled directly via `esbuild` (`core/claude_game_bundle.mjs`, 59.0 KB) without altering any upstream source files.

## Determinism Notes
- Although `src/simulator/` itself contains 0 direct RNG/clock calls, `src/game/` calls `Math.random()` in `WaveSystem.ts` (enemy spawn angle and wave shuffle) and `Date.now()` in `Projectile.ts` (ID generation) and `Enemy.ts` (`lastDamageTime`).
- `core/sim_runner.mjs` deterministically seeds `Math.random` with `mulberry32(rng_seed)` and replaces `Date.now()` with a monotonic simulation-frame clock before each run, restoring globals afterward.
- `WaveSystem.ts` registers a bound listener on the module-level `gameEvents` singleton (`GameEvents.EnemyKilled`) that `GameCore.destroy()` does not remove. Calling `gameEvents.removeAllListeners()` before and after each run eliminates cross-run listener leakage and memory growth.

## Scenarios
- `fresh_survival`: Default fresh tower (no permanent upgrades). Objective: maximize `final_score` (`higher_is_better: true`).
- `prestige_wave10`: Modest meta-progression preset (`startingDamage: 3, startingFireRate: 2, startingHealth: 3, goldMultiplier: 1.5, essenceGain: 1.0, multiShot: 1, bounce: 1`). Objective: clear all 10 predefined waves with 0 leaks (`damage_taken: 0`) in fewest frames (`higher_is_better: false`).
