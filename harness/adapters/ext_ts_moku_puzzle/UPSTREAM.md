# Upstream Provenance: `moku-labs/game`

- **Repository:** https://github.com/moku-labs/game
- **Commit SHA:** `b7f6a047d44f13faafa36f8a391c8a108a8f68bc` (Batch 61 `PASS_WITH_SHIM`)
- **License:** MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Language:** TypeScript (Bun-oriented; executed headlessly on Node.js v22.24.0 via `--experimental-strip-types` + `ts_shim.mjs`)

## Extracted Core Modules (Unmodified)

`moku-labs/game` is a deterministic 2D graph-based puzzle engine framework with transactional edge commits and no built-in genre rules. The following pure, zero-DOM upstream core modules are vendored verbatim under `upstream/`:

- `upstream/model/rng/prng.ts` — `hash32` (xmur3) and `nextUint32` (mulberry32) deterministic PRNG primitives
- `upstream/model/rng/api.ts` — `createRngApi` and `createRngView` seeded RNG stream manager
- `upstream/model/rng/types.ts` — RNG type definitions
- `upstream/flow/runner/define.ts` — `defineNode`, `defineFlow`, `type`, `exit`, `to`, `createOut` graph authoring helpers
- `upstream/flow/runner/journal.ts` — `hashText` (FNV-1a 32-bit), `entryHash`, `pushEntry`, `compact` deterministic edge-commit journal

## Headless Shim Notes

- `ts_shim.mjs` registers a lightweight Node `module.registerHooks` / loader hook to resolve extensionless relative `.ts` imports in the unmodified upstream files so they run under Node v22 (`--experimental-strip-types`) without Bun, PixiJS, or any DOM/browser API.
- The benchmark evaluates deterministic state-space solving across 8 graph-puzzle scenarios (rooms, keys, locked doors, toggle switches, one-way edges, dead-end traps) defined directly with upstream `defineNode`/`defineFlow`/`type`, seeded with `createRngView`, and committed edge-by-edge with `pushEntry`.
