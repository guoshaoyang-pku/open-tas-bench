# External Smoke Test — Batch 26 (PURE TRUE-TAS)

- **Host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, `g++ 11.4.0`, Python `3.10.12`, zero GPU, zero Mac CPU load)
- **Workspace:** `pro5kvrdma2:/tmp/open-tas-ext-batch26`
- **Fetch method:** `codeload.github.com` tarball via `curl` + exact 40-char HEAD SHA read from tar `pax_headers.comment` (GitHub REST API hit 403 rate limit on shared egress IP; zero `git clone`).
- **Dedup:** Checked against `342` known repo slugs across `data/*.json` and `harness/adapters/external_smoke*.json` (batches 2–25). Skipped collisions: `aaajiao/Danmaku`, `zanwei/ball-model-picker`, `religa/stepfever`. **0 collisions in final 6.**

## Batch 26 Candidates

| Rank | Repo | License | Genre | Pinned SHA | Syntax / Build | Unit / Smoke Verification | RNG / Clock Notes | Tier |
|---|---|---|---|---|---|---|---|---|
| 1 | `GIider/ringbeat` | MIT | Rhythm (ring chart) | `2e66134d48` | 105/105 JS pass | **96/96 `node --test` pass** (1,030ms, zero deps) | 40 seeded refs; verified deterministic seed plan test | **Immediate TRUE-TAS** |
| 2 | `pinebit/jev-tetris` | MIT | Falling-block Tetris | `7cc68d54d9` | 2/2 core JS pass | **11/11 `node --test` pass** (120ms, zero DOM) | `0 Date.now`, injectable RNG 7-bag in `public/game.js` | **Immediate TRUE-TAS** |
| 3 | `Blizzeq/neuro-racer-lab` | MIT | Racing / drift | `e9ff8a81d3` | 3/3 JS pass (TS src) | 8 Vitest suites + `train:headless` script | **`simulation.ts` (346 LOC): 0 `Math.random`, 0 `Date.now`, 0 `performance.now`** | **Immediate TRUE-TAS** |
| 4 | `brennengreen/rabbit-hole` | MIT | 120 Hz precision platformer | `da3819c852` | TS src (zero deps) | `tsc --noEmit` + Vitest scripts present | `0 Date.now` repo-wide; `player.ts`/`world.ts`/`layout.ts` clean | **Immediate TRUE-TAS** |
| 5 | `phaethix/polished-arcade-shooter` | MIT | Vertical shmup | `b324b70292` | 2/2 JS pass (TS src) | 15+ Vitest suites (incl. `core/rng-game.test.ts`) | `src/game/core/` has `0 Math.random / 0 Date.now / 0 performance.now` | Needs TS build |
| 6 | `matheuscamarques/plataformgame` | **AGPL-3.0** | Action platformer (C++17) | `66e9b64f00` | 340 C++ files (44k LOC) | `make test` headless suite declared | `-ffp-contract=off -fno-fast-math`, 0 JS clocks | License caveat (AGPL-3.0) |

## Top 4 Ready-to-Build Recommendations
1. **`GIider/ringbeat`** — Zero runtime deps, 105/105 JS syntax pass, and **96/96 headless `node --test` pass** in 1.03s including deterministic seed-plan verification.
2. **`pinebit/jev-tetris`** — Ultra-lean (876 LOC) pure no-DOM Tetris rules engine (`public/game.js`) with **11/11 passing `node --test`** checks in 120ms and injectable RNG 7-bag.
3. **`Blizzeq/neuro-racer-lab`** — Clean TS racing/drift simulation (`src/lib/simulation.ts`, 346 LOC, zero RNG/wall-clock calls) with bundled `train:headless` script and 8 Vitest suites.
4. **`brennengreen/rabbit-hole`** — Zero-dep 120 Hz fixed-timestep precision platformer (coyote time, jump buffering, variable jump height, corner correction) with zero `Date.now` calls repo-wide.
