# Upstream Provenance: `ext_ts_hanabi`

- **Repository:** https://github.com/bstnfrmry/hanabi
- **Commit SHA:** `9a9ce26ab14680cc48f7a105c32faec0cf002804`
- **License:** MIT (preserved verbatim in `UPSTREAM_LICENSE` and `upstream/licence`)
- **Batch 57 Status:** `PASS_WITH_SHIM`
- **Vendored Subset:** `upstream/src/lib/actions.ts`, `upstream/src/lib/state.ts`, `upstream/src/lib/game.ts`, `upstream/licence`, `upstream/README.md` (unmodified).
- **Runtime:** Node.js v22.24.0 native TypeScript transform-types (`--experimental-transform-types`) with `ts_loader.mjs` (`node:module` `registerHooks`). Zero npm dependencies, zero DOM.
- **Shims (`shims/`):**
  - `lodash.mjs`: pure-JS implementations of `cloneDeep`, `defaults`, `findIndex`, `flatMap`, `last`, `omit`, `range`, `shuffle`, `zipObject`.
  - `mem.mjs`: pass-through shim for `mem`.
  - `shuffle-seed.mjs`: deterministic SHA-256-seeded Fisher-Yates shuffle replacing npm `shuffle-seed`.
  - `id.mjs`: deterministic counter-based ID shim replacing `shortid`, `unique-names-generator`, and `crypto.getRandomValues`.
  - `ts_loader.mjs`: resolves `~/` tsconfig alias, extensionless relative `.ts` imports, `./id`, and external shims.
- **Determinism:**
  - `Date.now` is pinned to `1700000000000` in `adapter.mjs` (used only for `createdAt`/`endedAt` metadata).
  - Deck deal and starting player are deterministically seeded via `options.seed = "hanabi_deal_<seed>"` through `newGame` / `joinGame`.
  - State transitions run unmodified `commitAction`, `isGameOver`, `getScore`, `getMaximumScore`, and `getMaximumPossibleScore` from `upstream/src/lib/actions.ts`.
