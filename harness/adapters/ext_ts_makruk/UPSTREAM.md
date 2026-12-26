# Upstream: `kaisukez/makruk-js`

- **Repository**: https://github.com/kaisukez/makruk-js
- **Commit SHA**: `930350b0ab08fcc810dee380ebcf96d8fd1b84d2`
- **License**: MIT (`LICENSE.upstream`)
- **Version**: `4.0.2`
- **Batch 55 Smoke Status**: `PASS_WITH_SHIM`
- **Included Source**: `src/index.ts`, `src/bitboard.ts`, `src/bitboard/` (excluding `*.test.ts`), `src/common/` (excluding `*.test.ts`), `package.json`, `tsconfig.json`.
- **Runtime Shim**: `alias_hooks.mjs` registers a Node.js v22 ESM resolve hook (with `--experimental-transform-types`) to map TypeScript path aliases (`bitboard/*`, `common/*`, `0x88/*`) and extensionless/directory imports directly to `.ts` source files without installing `node_modules` or modifying upstream files.
- **Determinism**: Zero `Math.random` calls in `src/bitboard/` or `src/common/`. `Date.now()` is only invoked when a wall-clock `timeLimitMs` is passed to `iterativeDeepening`; this adapter runs fixed-depth search without any wall-clock deadline and uses a fresh transposition table per move for 100% reproducible determinism.
