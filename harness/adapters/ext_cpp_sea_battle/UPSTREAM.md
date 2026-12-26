# Upstream Metadata: `ext_cpp_sea_battle`

- **Upstream Repository:** `https://github.com/senqx/sea-battle`
- **Commit SHA:** `36ac2345086a288e61fbbf54f200c253546bb8f9` (short: `36ac2345086a`)
- **Language:** C++17
- **License:** MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Copyright:** `Copyright (c) 2023 lightningInARock`
- **Genre:** Battleship / Sea Battle deterministic turn-based naval tactics (10x10, Russian fleet: 1x4, 2x3, 3x2, 4x1; 8-connected no-touch rule with automatic sunk halo clearing)
- **Batch Source:** `external_smoke_batch58.{json,md}` (`PASS_CORE`, rank 1)

## Adaptation Notes

- Links **unmodified** upstream `game/SBGame.cpp` directly with `g++ -O2 -std=c++17`.
- Uses only public `SBGame` methods: `setupFleet()` (fed deterministically via redirected `std::cin` buffer), `getHitStatus(r, c)` (`'X'` miss, `'#'` hit, `'D'` destroyed/sunk, `'W'` all fleet destroyed), and `areValidCoordinates(r, c)`.
- Mirrors `SBGame::destroy()`'s 8-connected halo clearing on the attacker's belief grid without calling `processStatus('W')` (which calls `std::exit(0)` in the interactive CLI).
- Zero DOM, zero `rand()`/`srand()`, zero wall-clock randomness inside simulation logic.
- Evaluates 8 deterministic seeded fleet layouts (seeds `101, 202, 303, 404, 505, 606, 707, 808`) across 2 policies:
  - `baseline_parity_hunt`: checkerboard parity sweep (`(r+c)%2==0` then remaining cells) with orthogonal target mode on active hits and 8-connected halo clearing on sink.
  - `tas_prob_density`: exact remaining-fleet probability-density / Bayesian targeting over legal placements respecting known misses, cleared halos, sunk cells, and active hits (axis-aligned preference when 2+ hits align).
- Primary metric: `shots_to_win` (`higher_is_better: false`). Lower shots to sink all 10 ships (20 ship cells) is better.
