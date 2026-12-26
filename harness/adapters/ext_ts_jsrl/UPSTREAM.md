# Upstream Attribution: `slashman/jsrl`

- **Repository:** https://github.com/slashman/jsrl
- **Commit SHA:** `1feeb629898f1be647a83568ba89bf2c12fc2dd6`
- **License:** MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language / Engine:** TypeScript (turn-based roguelike engine)
- **Adapter ID:** `ext_ts_jsrl`

## Included Upstream Source (`upstream/src/ts/`)
Minimal headless core copied directly from upstream without Electron, Webpack, PixiJS, or UnicodeTiles browser assets:
- `Random.ts` (overridden at load time by `ts_shim.mjs` with seeded Mulberry32 PRNG)
- `LevelGenerator.ts`
- `LevelLoader.ts`
- `data/`: `Items.data.ts`, `ItemTypes.data.ts`, `Maps.data.ts`, `Races.data.ts`, `Tiles.data.ts`
- `model/`: `Being.class.ts`, `Item.class.ts`, `Level.class.ts`, `Player.ts`, `World.ts`
- `display/TestDisplay.ts`

## Headless Determinism Shim (`ts_shim.mjs`)
1. Defines a minimal `globalThis.window.ut.Tile` stub (replacing the browser `unicodetiles` dependency).
2. Registers a Node.js ESM `resolve` hook for extensionless relative `.ts` imports under Node v22 (`--experimental-strip-types`).
3. Registers an ESM `load` hook overriding `upstream/src/ts/Random.ts` to delegate `Random.n(a, b)` to a deterministic Mulberry32 PRNG seeded per scenario (`globalThis.__jsrlSetSeed(seed)`).
4. Overrides `TestDisplay.refresh()` and `message()` in memory to prevent `document.getElementById` calls during headless execution.

## Objective & Scenarios
- 8 deterministic seeded dungeon scenarios (including upstream `Maps.data.ts` `test` chamber loaded via `LevelLoader.loadLevel`, plus 7 structured/procedural dungeons with `BUSH`/`WATER` obstacles, `RAT` random-intent and `TROLL` chase-intent enemies, and upstream `Items`).
- Objective: collect all target items on the level and reach `STAIRS_UP` within `maxTurns` without losing all HP.
- Contact hazard: after `level.beingsTurn()`, each enemy ending its turn within Chebyshev distance 1 deals 1 damage to the player.
- Policies:
  - `baseline_greedy_v1`: Greedy closest-loot/exit policy without obstacle lookahead or enemy danger avoidance.
  - `tas_astar_risk_v1`: Risk-aware A* tactical planner with loot-order optimization, dynamic enemy chase-zone penalty field, and emergency kiting.
