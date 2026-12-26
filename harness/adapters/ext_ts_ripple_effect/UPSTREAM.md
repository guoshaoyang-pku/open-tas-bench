# Upstream Metadata: `sen-ltd/ripple-effect`

- **Repository**: https://github.com/sen-ltd/ripple-effect
- **Commit SHA**: `d71de600df0d4d056e43bd76ca29dafd08a8e22e`
- **Short SHA**: `d71de600df0d`
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: TypeScript (headless Node.js v22.24.0 `--experimental-strip-types`)
- **Core Files Copied Verbatim**:
  - `upstream/src/ripple.ts`
  - `upstream/src/puzzles.json`
- **Shim Notes**:
  - Zero shims required: `upstream/src/ripple.ts` has zero imports, zero DOM references, zero `Math.random` calls in the core solver/propagators/validator, and zero third-party runtime dependencies.
  - Runs directly under Node.js v22.24.0 `--experimental-strip-types`.
