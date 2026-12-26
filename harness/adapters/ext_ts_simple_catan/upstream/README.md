# Simple Catan

A browser-based, local hot-seat Settlers of Catan clone. TypeScript, PixiJS v8, no frameworks. Two to four players pass the mouse.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue)
![PixiJS](https://img.shields.io/badge/PixiJS-v8-orange)
![License](https://img.shields.io/badge/license-MIT-green)

## What it does

The core Catan loop: roll dice, collect resources, build roads/settlements/cities, trade with the bank, race to 10 victory points. Setup uses the snake draft (player order reverses between rounds). Longest road is tracked. The game enforces all placement rules, resource costs, and supply limits.

### What's in

- 19-hex board with randomized terrain, number tokens, and ports
- 2-4 player hot-seat on a single browser tab
- Full game loop: roll, distribute, build, trade, end turn
- Roads, settlements, cities with distance rule enforcement
- Bank trading at 4:1 (3:1 and 2:1 with ports)
- Longest road via DFS with opponent-settlement splitting
- Victory detection at 10 VP
- Setup phase with snake draft for all player counts

### What's not

- Development cards, robber, largest army
- Player-to-player trading
- Networking or AI opponents
- Sound or animation beyond basic rendering

## Running it

```bash
npm install
npm run dev
```

Opens at `localhost:5173`. Pick a player count and play.

### Building

```bash
npm run build
```

Output goes to `dist/`.

### Tests

```bash
npm test
```

123 tests across 9 suites covering board generation, game logic, validation, longest road, setup draft, and full integration simulations. All model code runs in Node with no browser dependency.

## How it works

The architecture enforces strict layer separation:

```
model/       Pure game logic. Zero rendering imports. Runnable in Node.
view/        PixiJS rendering. Reads GameState, never mutates it.
controller/  Bridges input and game logic. Validates, applies, re-renders.
utils/       Shared utilities (seedable PRNG, debug logging).
```

State transitions are immutable: `applyAction(state, action)` returns a new `GameState` via `structuredClone()`. The game phase is modeled as a discriminated union (setup, roll, main, gameOver), and the compiler enforces exhaustive case handling at every transition point.

The hex board uses axial coordinates with cube math for algorithms, following [Red Blob Games' hex grid guide](https://www.redblobgames.com/grids/hexagons/). Node and edge stitching during board generation ensures adjacent hexes share vertices and edges correctly across all 54 nodes and 72 edges.

## Attribution

The game logic is a TypeScript port of [Catanatron](https://github.com/bcollazo/catanatron) by Bryan Collazo, a Python Catan engine. The core state machine, action validation, resource distribution, and longest road algorithm were adapted from Catanatron's implementation and restructured into typed, immutable state transitions. [settlers-react](https://github.com/boiarqin/settlers-react) was referenced for TypeScript validation patterns and topology constants.

Built with [Claude Code](https://github.com/anthropics/claude-code).

## License

[MIT](LICENSE)
