# `ext_js_asteroids_ace` — Lead-Aiming & Predictive Dodge Agent

- **Game ID:** `ext_js_asteroids`
- **Level ID:** `arcade_survival_wave10_6000pts_0death`
- **Reused Adapter (read-only):** `harness/adapters/ext_js_asteroids/adapter.js`
- **Upstream Repo:** https://github.com/7affer/asteroids-html5
- **Pinned Commit SHA:** `ae7ac445c8a48292313e09a22f6def15c8a3d57e`
- **License:** MIT License

## Agent Design (`ace_lead_predict`)

Improvements over the prior `scripted_aim_dodge` baseline (which scored `3420` / 8 waves, died `t=1105` on `seed=42`, and `3160` / 7 waves, died `t=1368` on `seed=99`):

1. **Exact L1-Normalized Bullet Intercept Solver:** Upstream `Ship.turn()` normalizes mouse direction using L1 norm (`x / (|x| + |y|)`), so diagonal bullets travel slower (`~14.14` px/tick at 45° vs `20` px/tick cardinal). `solveIntercept` verifies candidate integer mouse coordinates against exact upstream bullet stepping (`20 * L1_norm`) and active bounds.
2. **Fire-and-Thrust Decoupling:** Tracks the exact upstream cooldown (`nextVirtualTime - ship.lastShot > 200` ms at `25 ms/tick`, i.e., every 9 ticks). On the 8 non-fire ticks between shots, mouse aim is dedicated purely to optimal predictive thrust/dodge.
3. **Predictive Ship Rollout (32-tick horizon):** Evaluates coasting, braking, and 24 directional thrust candidates (2-tick and 6-tick holds) with exact `0.98` friction and wraparound against linear asteroid trajectories, avoiding collision corridors and outer spawn bands (`115 px` margin).
4. **Value & Threat Target Prioritization:** Prioritizes imminent collision-course asteroids first, then high-value small fragments (`size <= 30`, `+100` pts) over large asteroids (`size > 30`, `+20` pts), with a short per-target cooldown history to avoid wasting shots on already-targeted asteroids.
5. **Safe Fire Deferral:** Fires on cooldown whenever safe; defers a shot by 1 tick only when both coasting and thrusting along the shot vector collide within `<= 4` ticks and dodging extends survival.

## Verified Results (Double-Run SHA-256 Verified)

| Seed | Solved | End Reason | Finish Tick | Score | Kills (L/S) | Waves | Shots | Determinism Hash |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `42` | `true` | `target_cleared` | `1176` | `6000` | `124` (`80`/`44`) | `12` | `126` | `sha256:f222f339ba9db2956f17b158981087f74d4352a2dd9bf134a0bb5c4efce67a67` |
| `99` | `true` | `target_cleared` | `1256` | `6160` | `132` (`88`/`44`) | `13` | `137` | `sha256:9dcf8ba5372dcda2eda4a0615298d61c0c7db2073c3a21232f5bb91a1c851a67` |

- Seed divergence verified: `seed=42` hash `!=` `seed=99` hash.
- Double-run replay verification passed for both seeds (`verified_double_run: true`).
