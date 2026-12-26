# Upstream Metadata — `ext_ts_patchwork`

- **Repository**: https://github.com/outsidedata/patchwork
- **Commit SHA**: `55c0aa0effbbd4abf16ef86893b4c2ba31e147b7` (short: `55c0aa0effbb`)
- **License**: MIT (`LICENSE.upstream` / `upstream/LICENSE`)
- **Language / Runtime**: TypeScript (`upstream/engine/engine.ts`), executed directly under Node.js v22.24.0 with `--experimental-strip-types`
- **Batch 54 Smoke Status**: `PASS_WITH_SHIM`
- **Determinism Audit**:
  - `upstream/engine/engine.ts`: 0 `Math.random`, 0 `Date.now`, 0 `performance.now`, 0 DOM refs
  - Repo-wide non-engine files (not vendored): 14 `Math.random`, 59 `Date.now`, 113 `performance.now`, 353 DOM refs
  - Engine provides deterministic `seeded(seed)` PRNG (`w.die()`), immutable JSON `save()`/`load()` snapshots, and step-based `inbox(seat, msg)` / `step(dt)` execution
  - `adapter.mjs` additionally installs a deterministic mulberry32 `Math.random` shim keyed per scenario seed
- **Adapter Scope (Transparency Note)**:
  - `outsidedata/patchwork` is a deterministic server-authoritative multiplayer **game engine framework** (not a pre-existing Uwe Rosenberg Patchwork board game).
  - This adapter imports the unmodified `upstream/engine/engine.ts` (`boot`, `seeded`, `noDie`) and runs a deterministic 2-player Patchwork-style tile-ring board game `Sim`/`Scene` directly inside the engine (`truth.open`, `truth.inbox`, `truth.step`, `truth.save`, `truth.load`, `w.die()`).
  - 8 curated seeded scenarios spanning standard 53-space, sprint 36-space, economy, tempo, asymmetric, scarce-leather, high-cost, and 7x7-quilt variants across both seat 0 (first mover) and seat 1 (second mover).
  - Benchmarks `baseline_greedy_v1` (depth-1 greedy button/cost heuristic) vs `tas_alphabeta_v1` (deterministic alpha-beta search using `truth.save()`/`truth.load()` snapshots with fixed depth & node budget, zero wall-clock cutoffs) against a fixed deterministic opponent (`opp_ab_d2_v1`).
  - Verified with 100% double-run determinism (`determinism_hash`, `actions_sha256`, `state_sha256`) on `pro5kvrdma2` (`nice -n 10`, zero GPU).
