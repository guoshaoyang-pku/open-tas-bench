# External Smoke Test Batch 34 — PURE TRUE-TAS Candidates

- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`, Node v22.24.0 at `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node`, `npm 10.9.9`, `bun=MISSING`)
- **Clone root**: `/tmp/open-tas-ext-batch34`
- **Fetch note**: Lightweight `git clone --depth 1` on `MacBook-Pro-3.local` -> slim tarball (excluding `.git`, `node_modules`, `shots`, `reference`, `docs`, heavy media) `scp` to `pro5kvrdma2` -> Mac temp removed. All installs, tests, builds, and RNG/clock audits ran on `pro5kvrdma2`.
- **Dedup baseline**: `data/games.json` (275 games) + 30 existing `external_smoke_batch*.json` files (785 unique lowercased identifiers)
- **Result**: **5/6 PASS (build/typecheck/tests), 1/6 PASS_TYPECHECK_NO_BUN** (all 6 MIT-licensed, zero duplicates, no Snake)

## Ranked Candidates

| Rank | Repo | Genre | Lang | Commit SHA | License | Sim Core | RNG/Clock | Smoke Test |
|---|---|---|---|---|---|---|---|---|
| 1 | `code-yeongyu/wobble-rush-3d` | 3D obstacle-course platformer/racer (Fall Guys-style) | TS | `b395e4a91ebd` | MIT | `src/shared/` (`rng`, `obstacles`, `npc`, `world`, `room-reducers`) | **CLEAN** in `src/shared/` (0 actual RNG/clock/DOM calls; 7 regex hits are doc comments) | **PASS_TYPECHECK_NO_BUN** — `npm install` exit 0, client & server `tsc --noEmit` exit 0; 38 test files require `bun` |
| 2 | `TMHSDigital/GH-Arcade` | Multi-game arcade suite (`breakout`, `drift`, `glide`, `hop`, `lander`, `pinball`, `pong`, `runner`, `siege`, `stack`, `tanks`; **exclude `snake`**) | TS | `e0d932011289` | MIT | `games/`, `shared/` | MIXED across 301 files (`Math.random` x48, `document.` x32, `rAF` x4, `performance.now` x6) | **PASS** — `npm ci` exit 0, `tsc --noEmit` exit 0, `vite build` exit 0 (994ms), `vitest run` **109/112 files, 2,085/2,112 tests** (27 fails are stripped `*.png` thumbnails) |
| 3 | `hunghdvn/car-racing` | 3D arcade racing (Velocity Rush) | TS | `d6aea3098be3` | MIT | `src/core/`, `src/game/`, `src/vehicles/` | PARTIAL (**0 `Math.random`** in 18 core files; shell uses `window.`/`rAF`/`performance.now`/`localStorage`) | **PASS** — `npm ci` exit 0, `tsc` + test `tsc` exit 0, `vite build` exit 0 (2.01s), `scripts/tests.mjs` **206 passed, 26 failed** (stripped `shots/`/`*.glb`/`*.png`) |
| 4 | `atomic14/harmless` | 3D space flight/combat sim (Elite-inspired) | TS | `7224e2b825f9` | MIT | `src/engine/`, `src/game/`, `src/engine/sight.ts` | PARTIAL (runtime wrappers in `src/engine/` & `src/game/`; pure Node helpers like `sight.ts`) | **PASS** — `npm ci` exit 0, `tsc --noEmit` exit 0, `vite build` exit 0 (1.20s), `test/sight.test.ts` 5/5 ok (full `npm test` hit `ENOENT docs/DAMAGE-PATHS.md` from stripped `docs/`) |
| 5 | `Mansour-ElCheikh/StarDefender-Alpha` | Fixed-timestep vertical arcade shooter | TS | `c4745992c071` | MIT | `src/engine/` (`objectPool.ts`, `Quadtree.ts`) | **CLEAN** in `src/engine/` (0 RNG/clock/DOM calls) | **PASS** — `npm install` exit 0, `tsc --noEmit` exit 0, `vitest run` **1/1 files, 3/3 tests** (1.98s), `vite build` exit 0 (2.95s) |
| 6 | `jonathanperis/speedy-bird-lynx` | Physics/timing arcade (Flappy Bird clone) | TS | `f384de770522` | MIT | `src/game/` (`engine.ts`, `preferences.ts`, `announcements.ts`) | **CLEAN** in `src/game/` (0 RNG/clock/DOM calls) | **PASS_CORE_TESTS** — `npm install` exit 0, `rstest run` **2/3 files, 28 passed** (824ms; `tests/app.test.tsx` missing stripped PNG); `tsc` reported 1 `TS2550` (`Array.at`) |

## Notes
- **Excluded duplicates** (already in `data/games.json` or batches 2–33): `mattias800/pocket-peak`, `JotJunior/space-pinball`, `religa/stepfever`, `phaethix/polished-arcade-shooter`, `selenebun/bullethell`, `triqui/triqui-engine`, `CoolSpring8/celeste-lite`, `ZoliQua/Space-Invaders-Game`, `ArturKos/arkanoid`, `Minjia-Hu/retro-arcade`.
- **Skipped oversized/slow clones**: `diffusionstudio/fuji-drift` (>160MB on Mac), `kitsorfan/ArgonautsOfTheGalaxy` (clone timeout).
- **Guardrail verification**: No edits made to `data/`, `site/`, or existing adapters; no git commit/push; Mac temp directory deleted.
