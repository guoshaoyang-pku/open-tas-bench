# Upstream Metadata: `gavq/kakuro-js`

- **Repository**: https://github.com/gavq/kakuro-js
- **Commit**: `cb6866fab9e1d4c4381473be2194a07bd959e7e1` (`cb6866fab9e1`)
- **License**: MIT (`LICENSE`, Copyright (c) 2016, copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: JavaScript (ES6, zero runtime dependencies needed to load `kakuro.js`)
- **Batch 66 status**: `PASS_CORE`
- **Adapter ID**: `ext_js_gavq_kakuro`
- **Static scan (`kakuro.js`)**: 0 DOM references, 0 `Math.random()`, 0 timers/RAF, 0 network calls; only `console.log` inside `solver()`.

## Headless Deterministic Adapter Notes

`engine.mjs` loads the unmodified upstream `kakuro.js` inside a Node.js `vm` context (from `KAKURO_UPSTREAM_DIR`, defaulting to `/dev/shm/kakuro_js_tas`) and exposes upstream cell classes (`EmptyCell`, `ValueCell`, `DownAcrossCell`, `DownCell`, `AcrossCell`), constructors (`e`, `v`, `da`, `d`, `a`), `drawRow`/`drawGrid`, `solveStep`/`solveRow`/`solveColumn`/`solveGrid`, and `gridEquals`.

- **Zero randomness**: Kakuro solving and replay are 100% deterministic.
- **No upstream modification**: Upstream `kakuro.js` is never edited on disk. Because it uses ES6 top-level `class`/`const` declarations without `module.exports`, `engine.mjs` appends an in-memory export footer when compiling inside `vm.runInContext`.
- **Two agents**:
  - `baseline`: Naive chronological bounded backtracking solver (tries digits 1–9 in row-major cell order with a fixed node budget `maxNodes = 400`).
  - `tas_solver`: Upstream `kakuro.js` iterative fixed-point constraint propagation (`solveGrid` until `gridEquals` converges), followed by exact MRV (minimum remaining values) + forward-propagation backtracking if any cell still has multiple candidates.
- **Replay & Verification**: Every action is a canonical cell assignment string `"r,c=val"` emitted in solving order. The verifier replays actions strictly against the parsed puzzle grid, checks all-different and exact-sum constraints on every across/down run, computes a `sha256:` `determinism_hash`, and double-runs every puzzle × agent pair to confirm exact determinism.
