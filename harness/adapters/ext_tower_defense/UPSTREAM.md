# Upstream: `gamelabz/html5-game-tower-defense`

- **Repository:** https://github.com/gamelabz/html5-game-tower-defense
- **Pinned Commit SHA:** `8caa9483da02a1c729ae1bf54f38e7fa158c5783`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch9/html5-game-tower-defense`
- **Core Files Loaded Unmodified (Node `vm`):**
  - `game.js` — HTML5 Canvas Tower Defense game logic, wave progression, pathing, targeting, and rendering

## Determinism Contract

- Loads upstream `game.js` unmodified inside an isolated Node.js `vm.Context` with minimal deterministic DOM, Canvas 2D spy, and `requestAnimationFrame` stubs.
- Zero RNG: upstream `game.js` uses no `Math.random()` or wall-clock timers (`Date.now()`/`performance.now()`). Simulation advances strictly 1 frame per invoked `requestAnimationFrame` callback at `60 Hz`.
- Action tokens dispatch directly to upstream DOM event listeners:
  - `"START"` — clicks `#start` (`startWave()`)
  - `"BUILD:<col>:<row>"` — clicks `<canvas>` at center of tile `(col, row)` (`buildTower(col, row)`)
  - `"WAIT:<frames>"` — advances `<frames>` deterministic `requestAnimationFrame` ticks (run-length encoded for compact replays)
- State hashing reads HUD elements (`#money`, `#lives`, `#wave`, `#message`), placed tower coordinates (confirmed by `money` dropping by `COST = 30`), and rendered circle geometry captured read-only from the Canvas 2D spy (`enemies`, `towers`, `bullets`, `base`), then computes SHA-256.
- Upstream mechanics: 13x13 grid (`520x520` px, `T = 40`), 30-cell path from `[0,1]` to `[11,11]`, starting `money = 100`, `lives = 20`, tower `COST = 30`, `range = 2.4 * T = 96 px`, `rate = 28` frames, `dmg = 10`, enemy `hp = 20 + wave * 8`, `speed = 1.1 + wave * 0.05`, kill reward `+8` money, wave size `6 + wave * 2`. No splash, slow, upgrade, or sell mechanics.
- Strict hard clear target: `wave_120_clear_lives_gt_0` (clear 120 waves without losing all 20 lives). Under unmodified upstream rules, the greedy 89-tower coverage placement first leaks at wave 114 and loses at wave 116 (`solved: false`, honestly recorded).
