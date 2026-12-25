# External Smoke Test — Batch 27 (PURE TRUE-TAS)

- **Host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, `g++ 11.4.0`, Python `3.10.12`, zero GPU, zero Mac CPU load)
- **Workspace:** `pro5kvrdma2:/tmp/open-tas-ext-batch27`
- **Fetch method:** `codeload.github.com` tarball via `curl` + exact 40-char HEAD SHA read from tar `pax_headers.comment` (zero `git clone`).
- **Dedup:** Checked against `344` known repo slugs across `data/*.json` and `harness/adapters/external_smoke*.json` (batches 2–26). **0 collisions in final 6.**

## Batch 27 Candidates

| Rank | Repo | License | Genre | Pinned SHA | Syntax / Build | Unit / Smoke Verification | RNG / Clock Notes | Tier |
|---|---|---|---|---|---|---|---|---|
| 1 | `js13kGames/prism` | MIT | Precision puzzle-platformer | `7285c3961c` | 39/39 JS pass | **40/40 levels + 1,080 jittered runs pass** (`node test/sim.test.js`, exit 0, zero deps) | `src/sim.js` (284 LOC): 0 `Date.now`, 0 `perf.now`, 0 `rAF`; `levels.js` pure | **Immediate TRUE-TAS** |
| 2 | `mpmamaci/rump-and-jun` | MIT | Fixed-60Hz runner/platformer | `d16250c648` | 39/39 JS pass | **`node tools/check-chunks.mjs` pass** (37 chunks, zero deps) + Mulberry32 match | `0 Date.now` repo-wide; `physics.js` (37 LOC) 0 RNG/clock/DOM | **Immediate TRUE-TAS** |
| 3 | `vihithr/JSIdleShmup` | MIT | Danmaku / shmup RL testbed | `8b13939444` | 20/20 JS pass | Built-in headless RL scripts (`tools/ppo.mjs`, `evolve-brain-v2.mjs`) | `ecs-world.js`/`systems.js`/`enemies.js`/`stages.js`: 0 RNG/clock | **Immediate TRUE-TAS** |
| 4 | `ahrazzle/typejoy` | MIT | Rhythm-timing typing | `f731cc9021` | 1/1 JS pass (TS src) | 4 `tsx` suites declared (`judge`, `beatmap-generator`, `eventbus`, `integration`) | `0 Date.now` repo-wide; `BeatClockJudge.ts` 0 `Math.random`/0 `rAF` | Needs TS build |
| 5 | `OBdangshang07/Opus5_rhythm_game` | MIT | Rhythm game (TS) | `02c1bd5c26` | TS workspace | `client/tests/engine.spec.ts` (1,009 LOC, 0 `Math.random`/0 `Date.now`/0 `rAF`) | Clean `client/src/core/{audio,chart,game,render,tutorial}` split | Needs TS build |
| 6 | `Jon-Westbrook/pinball` | MIT | Physics pinball (Matter.js) | `7c47d24b1f` | Single-file `index.html` | None | Deterministic Monte Carlo pre-simulation inside `index.html` | Reference only |

## Top Ready-to-Build Recommendations
1. **`js13kGames/prism`** — Zero runtime deps, 39/39 JS syntax pass, and **40/40 verified solvable levels + 1,080 jittered indigo runs pass headless** (`node test/sim.test.js`, exit 0) with zero `npm install`, plus a wavedash mode.
2. **`mpmamaci/rump-and-jun`** — Zero runtime deps, 39/39 JS syntax pass, fixed-60Hz vanilla ESM platformer-runner with verified Mulberry32 determinism (`src/core/random.js`) and `check-chunks.mjs` passing across 37 chunks.
3. **`vihithr/JSIdleShmup`** — Decoupled ECS bullet-hell shmup (20/20 JS pass) whose `ecs-world.js`, `systems.js`, `enemies.js`, and `stages.js` have zero RNG/clock calls and ship with headless RL scripts (`tools/ppo.mjs`, etc.).
4. **`ahrazzle/typejoy`** — Zero-dep MIT rhythm-timing judge engine with clean `BeatClockJudge.ts` / `BeatMap.ts` separation and 4 `tsx` test suites (needs devDeps to run).
