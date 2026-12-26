# Upstream Metadata: `remarkablegames/match3`

- **Repository**: https://github.com/remarkablegames/match3
- **Commit SHA**: `2a531b67c45ab7edd30c72ffd40bd3ddae6383fa`
- **Short SHA**: `2a531b67c45a`
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: TypeScript (headless Node.js v22.24.0 `--experimental-strip-types`)
- **Core Files Copied Verbatim**:
  - `upstream/src/constants.ts`
  - `upstream/src/types.ts`
  - `upstream/src/game.ts`
- **Shim Notes**:
  - `ts_shim.mjs` registers a Node.js ESM loader hook that resolves extensionless relative imports (`./constants`, `./types`) inside `upstream/src/` to `.ts` files so the unmodified upstream TypeScript core runs directly under Node.js v22.24.0 `--experimental-strip-types`.
  - `Math.random` is overridden solely during deterministic grid creation, cascade refills, and solver simulation using a seeded Mulberry32 PRNG whose state is saved and restored cleanly.
  - Zero DOM, zero `Date.now()`, zero third-party runtime dependencies.
