# Upstream Source: johnameyer/cards-ts

- **Repository:** https://github.com/johnameyer/cards-ts
- **License:** MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Commit SHA:** `9bad97d4663e733ecc741f971f66d5283fa72332` (`9bad97d4663e`)
- **Engine Subset:** Unmodified TypeScript sources from `libs/core/src/`, `libs/state-machine/src/`, and `libs/hearts/src/` copied into `upstream/libs/`.
- **Zero-DOM:** Entire repository has zero DOM references.
- **Determinism & Shims:**
  - `ts_shim.mjs` registers a Node v22 ESM loader hook (`--experimental-transform-types`) mapping `@cards-ts/{core,state-machine,hearts}` and relative `.js` imports inside `upstream/` to `.ts`, and resolving `inquirer`, `inquirer-select-line`, and `rxjs` to minimal headless shims in `shims/`.
  - Upstream `Deck` shuffles via `Math.random()`. Each match runs inside a deterministic seeded mulberry32 `Math.random` override (restored in `finally`), leaving all upstream files unmodified.
  - All 4 players run deterministic policies synchronously through `gameFactory.getGameDriver(...)`.
