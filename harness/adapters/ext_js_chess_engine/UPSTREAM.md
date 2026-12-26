# Upstream: josefjadrny/js-chess-engine

- **Repository**: https://github.com/josefjadrny/js-chess-engine
- **Commit SHA**: `25c8a1f077b81999faa78d504c74ec42639903b1` (`25c8a1f077b8`)
- **License**: MIT (`LICENSE.upstream`)
- **Language**: TypeScript (zero runtime dependencies, 0 DOM calls)
- **Batch 53 Smoke Status**: `PASS_WITH_SHIM`
- **Smoke Notes**: Zero-dep TS chess engine (`src/core`, `src/ai`), 0 DOM, 1 `Math.random` (only active when `randomness > 0`; `AIEngine` also defaults `fullMoveNumber === 1` to `OPENING_RANDOMNESS = 5` unless `randomness: 0` is explicitly passed). Root `index.js` is a v2 build stub.

## Shim (`ts_loader.mjs`)

- Uses Node v22.24.0 built-in `module.registerHooks` and `module.stripTypeScriptTypes(..., { mode: "transform" })` to run the unmodified TypeScript sources under `vendor/` directly with zero build step and zero npm installs.
- Resolves extensionless relative imports (`.ts` and `/index.ts`) and strips TypeScript-only import/export specifiers (interfaces/type aliases imported without `import type`).
- Forces `randomness: 0` explicitly on every `game.ai(...)` call for 100% deterministic execution.

## Benchmark Design

- 8 curated chess positions across openings (`opening_italian`, `opening_sicilian`), tactical mates (`mate1_backrank`, `mate2_opera`), midgames (`midgame_kiwipete`, `midgame_ruylopez`), and endgames (`endgame_lucena`, `endgame_kqk`). All positions have White to move.
- Fixed deterministic Black opponent: `opp_lv2` (`level: 2`, `ttSizeMB: 2`, `randomness: 0`).
- Benchmarked White agents:
  - `baseline_lv1` (`level: 1`, `baseDepth: 1`, `extendedDepth: 0`, `checkExtension: false`, `qMaxDepth: 0`, `ttSizeMB: 0.25`, `randomness: 0`)
  - `tas_lv4` (`level: 4`, `baseDepth: 3`, `extendedDepth: 2`, `checkExtension: true`, `qMaxDepth: 2`, `ttSizeMB: 4`, `randomness: 0`)
- Draws (stalemate, threefold repetition, 50-move rule, `maxPlies` cap) and losses are preserved honestly with `solved: false`.
