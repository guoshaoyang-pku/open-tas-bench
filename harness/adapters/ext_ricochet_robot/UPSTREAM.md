# Upstream: `fabiottini/ricochet-robot`

- **Repository:** https://github.com/fabiottini/ricochet-robot
- **Pinned Commit SHA:** `345679d179020e06381f28c9a86580777d7656de`
- **License:** MIT License (verified in `LICENSE.txt`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch5/ricochet-robot`
- **Core Files Loaded Unmodified in Node `vm`:**
  - `js/jsonManager.js`
  - `js/tableManager.js`
  - `js/robotManager.js`
  - `jsonConfiguration/wall.json`
  - `jsonConfiguration/robots.json`
  - `jsonConfiguration/destination.json`

## Determinism Contract

- All upstream board construction, wall collision, robot collision, and win-detection logic runs unmodified inside a fresh Node.js `vm` context per game instance.
- No jQuery library or browser DOM is required: a minimal in-memory `$` stub backs element classes (`topWall`, `bottomWall`, `leftWall`, `rightWall`, `specialCenter`), `.data()` attributes (`actualrow`, `actualcol`, `robotname`, `destination`), synchronous `$.getJSON()` reads from `jsonConfiguration/`, and instant `.animate()` completion callbacks that invoke upstream's exact win check.
- Zero RNG, zero wall-clock calls, zero timers (`Math.random` is disabled in the `vm` sandbox to assert non-use).
- Action tokens map directly to `robotManager.muovi(robotID, direzione)`:
  - `"blue:U"` -> `("blue", 0)` (`UP`)
  - `"red:D"` -> `("red", 1)` (`DOWN`)
  - `"green:R"` -> `("green", 2)` (`RIGHT`)
  - `"yellow:L"` -> `("yellow", 3)` (`LEFT`)
- Upstream quirks preserved verbatim:
  - In `jsonManager.generateCompleteJSON()`, the combined wall+destination branch checks `arr.length == 4` (reusing `arr` from the previous wall-only cell). On the default board, cell `(11,9)` follows wall-only cell `(11,5)` (`length === 4`), so `(11,9)` correctly receives walls `[0,1,0,1]` and destination `"yellow"`.
  - Center 2×2 block (`[7..8][7..8]`) is marked `special: 1` with all four walls set to `1`.
  - Win condition in `robotManager.muovi()` checks `robotName == cellDestination || cellDestination == JOLLY`.
  - `jsonConfiguration/optimal.json` is not fed to the solver; it is only cross-checked as a reference after solving.
