# Upstream: gddickinson/table_games

- **Repository**: https://github.com/gddickinson/table_games
- **Commit SHA**: `c6185a5621759fcf7ee2b9b04c076dee4c8bfeac` (short: `c6185a562175`)
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim)
- **Language / Runtime**: JavaScript (Node.js CommonJS, tested on `v22.24.0`)
- **Headless Entry**: `upstream/run-headless.js` and `upstream/js/*.js` (21 headless Mahjong modules; browser UI/DOM files excluded)
- **Determinism Shim**:
  - `Math.random` replaced with a seeded Mulberry32 PRNG keyed per `rng_seed` before each deal so `js/wall.js` produces identical shuffled walls and initial hands for both policies on a given seed.
  - `Date.now` and `performance.now` shimmed to deterministic monotonic counters starting at `1700000000000` (with `realNow` preserved only for wall-clock `elapsed_sec` telemetry).
  - Minimal `window`, `document`, `localStorage`, and `requestAnimationFrame` stubs provided exactly as in `run-headless.js`.
- **Policy Comparison (Seat 0 vs. 3 upstream `AIEngine` opponents at Seats 1–3)**:
  - `baseline_naive_discard_v1`: naive discard (always discards `lastDrawnTile` / fallback last concealed tile) and declines all optional `pong`/`chow` claims.
  - `tas_shanten_safe_v1`: upstream `MJ.AIEngine.AIEngine` shanten + tile-efficiency (ukeire) + danger/safe-discard heuristic with `shouldClaimMeld` evaluation.
