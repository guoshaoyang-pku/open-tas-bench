# ext_js_witch_and_whiskers

- Upstream: `tomasz-grzeskowiak/witch-and-whiskers`
- Commit: `1d09f15ba4402c74b3078c0903e62e46df75a8f6` (`1d09f15b`)
- License: MIT (`LICENSE`)
- Engine: `src/engine.js` (pure JS turn-based roguelike rules, zero `Math.random` calls inside logic, injectable `rnd` parameter in `newRun(meta, rnd, daily)`)
- Goal: Clear all 9 cellar floors and defeat Grimble from a fresh `newMeta()` (0 perks, 0 deaths, 0 coins).
- Score formula: `(solved ? 5000 : 0) + floor * 200 + kills * 15 + hp * 25 + earned * 5 - turn` (clamped to `>= 0`).
- Action vocabulary:
  - Movement: `U`, `R`, `D`, `L`, `W` (wait)
  - Abilities/items: `FIRE`, `SWAP`, `NIP`, `POT`, `ITEM`
  - Progression: `MEM`, `GO:0`/`GO:1`, `BOON:<idx>` (single `offer(G)` RNG advance), `MEET`, `EVT:<idx>`/`EVT:SKIP`, `DESC`
- Policies:
  - `baseline_bot`: Faithful deterministic port of upstream `tools/bot.js` (separate policy PRNG).
  - `tas_beam_lookahead`: Multi-step beam search over exact cloned engine state + Mulberry32 PRNG state, with boon/event/trinket evaluation.
