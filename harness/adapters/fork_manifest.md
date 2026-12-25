# Open-TAS-Bench Read-Only Fork Manifest

- **Generated:** `2026-12-25T09:06:01Z`
- **Mode:** Strictly read-only (no GitHub forks created, no commits or pushes, no existing repo files modified)
- **Verified permissive repos:** **19** (all **19** ready for one-click GitHub fork + submodule/vendor import)
- **Verified permissive replays:** **70** (`70` double-run SHA-256 verified)
- **Sources scanned:** `19` `ext_*/UPSTREAM.md` files, `5` smoke JSON files, and `submissions/runs/ext_*.json`

## License Breakdown (Verified Permissive)

| License | Repo Count |
|---|---:|
| `MIT` | 17 |
| `BSD-3-Clause` | 1 |
| `MIT / Zlib` | 1 |

## Engine Type Breakdown (Verified Permissive)

| Engine Type | Repo Count |
|---|---:|
| JS VM | 16 |
| Native C | 1 |
| Python (pygame-ce headless) | 1 |
| WebGL Puppeteer | 1 |

## Verified Permissive Upstream Repos

| `owner/repo` | Pinned SHA | License | Verified Replays | Engine Type | Fork/Vendor Ready | Notes |
|---|---|---|---:|---|:---:|---|
| [`ghewgill/puzzles`](https://github.com/ghewgill/puzzles) | `01c3e382d9` | `MIT` | 19 | Native C | Yes | 16 compiled CLI puzzles (b1+b2+b3); zero GUI deps (clang -O2 + nullfe.c) |
| [`increpare/PuzzleScript`](https://github.com/increpare/PuzzleScript) | `8abf7da0ba` | `MIT` | 16 | JS VM | Yes | 8 bundled demo games (b1+b2+b3); zero external npm deps |
| [`tombackert/ninja-game`](https://github.com/tombackert/ninja-game) | `095b9d244d` | `MIT` | 3 | Python (pygame-ce headless) | Yes | Requires isolated venv with pygame-ce==2.5.6 + numpy; dummy SDL drivers |
| [`ctbot000/rhythm-game`](https://github.com/ctbot000/rhythm-game) | `1a42d2e082` | `MIT` | 2 | JS VM | Yes | Unmodified ES modules (songs.js, chart.js) at 1000 Hz |
| [`dmcinnes/HTML5-Asteroids`](https://github.com/dmcinnes/HTML5-Asteroids) | `930301cbda` | `MIT` | 2 | JS VM | Yes | Unmodified vector typeface + game.js; real pointInPolygon |
| [`fabiottini/ricochet-robot`](https://github.com/fabiottini/ricochet-robot) | `345679d179` | `MIT` | 2 | JS VM | Yes | RNG-free unmodified json/table/robotManager.js |
| [`gabrielecirulli/2048`](https://github.com/gabrielecirulli/2048) | `478b6ec346` | `MIT` | 2 | JS VM | Yes | Unmodified tile/grid/game_manager in Node vm |
| [`giotiskl/Canvas-Bird`](https://github.com/giotiskl/Canvas-Bird) | `9337781a4d` | `MIT` | 2 | JS VM | Yes | Single-file app.js; zero external deps |
| [`jakesgordon/javascript-breakout`](https://github.com/jakesgordon/javascript-breakout) | `eed59e2aff` | `MIT` | 2 | JS VM | Yes | Unmodified game/breakout/levels.js in Node vm |
| [`jakesgordon/javascript-racer`](https://github.com/jakesgordon/javascript-racer) | `3e8a060b59` | `MIT` | 2 | JS VM | Yes | v4.final.html fixed 60 Hz; zero external deps |
| [`jakesgordon/javascript-tetris`](https://github.com/jakesgordon/javascript-tetris) | `e5c0c42f7d` | `MIT` | 2 | JS VM | Yes | Unmodified stats.js + inline script in Node vm |
| [`jakesgordon/javascript-tiny-platformer`](https://github.com/jakesgordon/javascript-tiny-platformer) | `50cbd06c41` | `MIT` | 2 | JS VM | Yes | Pure JS platformer; >190k steps/s headless |
| [`js13kGames/radius-raid`](https://github.com/js13kGames/radius-raid) | `556f01b1fe` | `MIT` | 2 | JS VM | Yes | 16 unmodified JS files in Node vm with jsfxr stubbed |
| [`js13kGames/xx142-b2exe`](https://github.com/js13kGames/xx142-b2exe) | `e85923f572` | `MIT` | 2 | JS VM | Yes | RNG-free fixed 20 Hz ghost-replay puzzle platformer |
| [`patorjk/JavaScript-Snake`](https://github.com/patorjk/JavaScript-Snake) | `3243086c0b` | `MIT` | 2 | JS VM | Yes | Unmodified src/js/snake.js using built-in AI API |
| [`phoboslab/q1k3`](https://github.com/phoboslab/q1k3) | `8ee934856c` | `MIT / Zlib` | 2 | WebGL Puppeteer | Yes | Core MIT; modified Sonant-X audio Zlib. Headless SwiftShader WebGL verified (~111 FPS) |
| [`phoboslab/underrun`](https://github.com/phoboslab/underrun) | `f933e29152` | `MIT` | 2 | JS VM | Yes | Pure Node vm with zlib PNG decoder + WebGL stub; LICENSE.md is MIT (package.json boilerplate says ISC) |
| [`taniarascia/sokoban`](https://github.com/taniarascia/sokoban) | `23ee71c465` | `MIT` | 2 | JS VM | Yes | RNG-free unmodified constants/utils/Sokoban.js |
| [`wayou/t-rex-runner`](https://github.com/wayou/t-rex-runner) | `5455bfa408` | `BSD-3-Clause` | 2 | JS VM | Yes | Unmodified index.js at fixed 60 Hz |

## Permissive Candidates (Smoke-Checked Only — Not Yet Replay-Verified)

| `owner/repo` | Pinned SHA | License | Smoke Status | Language | Effort |
|---|---|---|---|---|---|
| [`Fragsurf/airaccel`](https://github.com/Fragsurf/airaccel) | `09c85458a1` | `MIT` | `syntax_ok_missing_npm_deps` | TypeScript | medium |
| [`StrykerKKD/SpaceInvaders`](https://github.com/StrykerKKD/SpaceInvaders) | `6de3f7cfe5` | `MIT` | `syntax_ok` | JavaScript | medium |
| [`fogleman/rush`](https://github.com/fogleman/rush) | `3e3b839689` | `MIT` | `build_failed_missing_boost` | - | - |
| [`godfryd/noiz2sa`](https://github.com/godfryd/noiz2sa) | `56488e7548` | `BSD-2-Clause` | `partial_syntax_ok_blocked_no_sdl1` | C++ | medium |
| [`iamkun/tower_game`](https://github.com/iamkun/tower_game) | `c6fa84afe1` | `MIT` | `syntax_ok_missing_npm_deps` | JavaScript | medium |
| [`js13kGames/13th-floor`](https://github.com/js13kGames/13th-floor) | `21c2274be3` | `MIT` | `syntax_ok_missing_npm_deps` | TypeScript | medium |
| [`mgerdes/Open-Golf`](https://github.com/mgerdes/Open-Golf) | `b9029f1e80` | `MIT` | `core_c_syntax_ok_blocked_no_cmake` | C | medium |
| [`mpSchrader/gym-sokoban`](https://github.com/mpSchrader/gym-sokoban) | `8e06e44e8b` | `MIT` | `ast_ok_blocked_missing_python_deps` | Python | easy |
| [`nullpomino/nullpomino`](https://github.com/nullpomino/nullpomino) | `4de098dd0b` | `BSD-3-Clause` | `static_ok_blocked_missing_jdk_maven` | Java | hard |
| [`utilForever/baba-is-auto`](https://github.com/utilForever/baba-is-auto) | `f507131729` | `MIT` | `blocked_missing_cmake_and_vcpkg` | - | - |

## Excluded (Non-Permissive / Unlicensed / NOASSERTION)

| `owner/repo` | Pinned SHA | License | Status |
|---|---|---|---|
| [`patronus-ai/speedrun_bench`](https://github.com/patronus-ai/speedrun_bench) | `8824f0eac7` | `NONE_FOUND` | `static_inspection_only_no_docker` |
| [`omicronrex/aiwana.html`](https://github.com/omicronrex/aiwana.html) | `50de84f318` | `Renex Engine License (NOASSERTION)` | `adapted_double_run_verified_3_replays` |
