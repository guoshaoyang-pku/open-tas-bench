# External Real-Repo Smoke Tests — Batch 9

- **Host:** `Mac.lan` (`Darwin arm64`, `Darwin 25.5.0 RELEASE_ARM64_T6050`)
- **Tools:** `git`, `node v26.3.0`, `Apple clang 15.0.0`, `python3`
- **Clone Root:** `/tmp/open-tas-ext-batch9`
- **Isolation:** Only `harness/adapters/external_smoke_batch9.json` and `harness/adapters/external_smoke_batch9.md` written. No changes to `data/`, `site/`, existing adapters, or git commits/pushes.
- **Deduplication:** All 6 repos verified absent from `data/games.json` and `/tmp/open-tas-ext-batch{1..8}/`. (`EdwardDunn/Platform-Game` had a false-positive substring hit only on the generic `"platform-game"` tag in `data/games.json`.)

## Summary Table

| Repo | Lang | License | Pinned SHA | Syntax | Smoke Status | Double-Run Match | Seed-Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ricardo-foundry/canvas-vampire-survivors` | JS | MIT (`LICENSE`) | `e616704889e5` | 47/47 passed | `pass_headless_deterministic` | Yes (`a397cf09...`) | Yes (`7224d8f0...`) |
| `gamelabz/html5-game-tower-defense` | JS | MIT (`LICENSE`) | `8caa9483da02` | 1/1 passed | `pass_headless_deterministic` | Yes (`09008e66...`) | No (fixed wave) |
| `ericmaddox/html-dungeon-crawl` | JS | MIT (`LICENSE`) | `aa58f6dcbc8c` | 1/1 passed | `pass_headless_deterministic` | Yes (`516bde69...`) | Yes (`3e3987f8...`) |
| `selenebun/bullethell` | JS | MIT (`LICENSE`) | `75173f8c3786` | 23/23 passed | `pass_syntax_requires_p5_dom` | N/A (p5 DOM) | N/A |
| `EdwardDunn/Platform-Game` | JS | MIT (`LICENSE.md`) | `5b35d6ab05ee` | 1/1 passed | `pass_syntax_requires_dom_timers` | N/A (DOM timers) | N/A |
| `atenaraeisi/terminal-rogue` | C | MIT (`LICENSE`) | `d9af3a4196bb` | 7/8 passed | `partial_clang_syntax_gcc_ext` | N/A (`menu.c:124`) | N/A |

## Repo Notes

### 1. `ricardo-foundry/canvas-vampire-survivors`
- **SHA:** `e616704889e57efc9c1f49098786a95c364008d3` (MIT)
- **RNG/Clock:** 42 `Math.random()`, 15 `Date.now()`, 21 `new Date`, 24 `performance.now()`, 2 `requestAnimationFrame`, 19 timers.
- **Check:** All 47/47 `.js` files pass `node --check`. Built-in `node --test test/*.test.js` passed **277/279** (2 failed in `test/stages_daily.test.js` date-pruning assertions under the `2026-12-25` host clock).
- **Determinism:** ESM double-run of `src/daily.js` (`dailyChallenge`/`dailySeed`) matched on `2026-12-25` (`seed=2919516116`, `stage=tundra`, `bossOffset=-43`, `sha256=a397cf0907e0b6e38b839b6daadab2812ec3f4571f32bb413be3d8ed792f0ecb`) and diverged on `2026-12-26` (`seed=3946524419`, `bossOffset=-8`, `sha256=7224d8f09ca4c020319ca2130963a84fed61462dc578f03b8b750b752be4bdc2`).

### 2. `gamelabz/html5-game-tower-defense`
- **SHA:** `8caa9483da02a1c729ae1bf54f38e7fa158c5783` (MIT)
- **RNG/Clock:** 0 `Math.random()`, 0 `Date.now()`/`new Date`/`performance.now()`, 2 `requestAnimationFrame`, 0 timers.
- **Check:** `game.js` (zero runtime dependencies) ran headlessly in Node VM with minimal Canvas/DOM stubs.
- **Determinism:** Placing 3 towers, clicking start, and stepping 300 rAF frames produced 65,593 draw calls, `money=34`, `lives=20`, `wave=1`, and identical SHA-256 (`09008e660da124c8fbfe19bd4bdfc403f7c53a7ecbb26830a77adaa295fecda6`) across `seed=42` (runs 1 & 2) and `seed=99`.

### 3. `ericmaddox/html-dungeon-crawl`
- **SHA:** `aa58f6dcbc8c50b2e306b03db708486cf6e1d101` (MIT)
- **RNG/Clock:** 3 `Math.random()`, 0 `Date.now()`/`new Date`/`performance.now()`, 1 `requestAnimationFrame`, 1 timer.
- **Check:** Inline `<script>` extracted to `/tmp/open-tas-ext-batch9/_dungeon_inline.js` passed `node --check` and executed cleanly in Node VM.
- **Determinism:** Clicking `startBtn`, sending 8 scripted Arrow key inputs, and stepping 60 rAF frames with seeded LCG `Math.random` matched across both `seed=42` runs (`draw_calls=226011`, `rng_calls=136`, `game_seed=252345174`, `pos=[1,2]`, `sha256=516bde69f6df20af22cd646b01b835dee5b98d65a866e25c03d39a9f419d315a`) and diverged on `seed=99` (`draw_calls=229062`, `rng_calls=181`, `game_seed=274435663`, `pos=[3,1]`, `sha256=3e3987f8703f4d4d85c324ac3b3fbb334e9420038c6928bd942fa4c53dc7e197`).

### 4. `selenebun/bullethell`
- **SHA:** `75173f8c37868ac7f30b886da6d28560e8e4418b` (MIT, Amelia Clarke)
- **RNG/Clock:** 10 `Math.random()`, 3 `Date.now()`, 7 `new Date`, 3 `performance.now()`, 1 `requestAnimationFrame`, 9 timers.
- **Check:** All 23/23 `.js` files pass `node --check`. Requires p5.js DOM runtime (`scripts/lib/p5.min.js`) for full execution (`pass_syntax_requires_p5_dom`).

### 5. `EdwardDunn/Platform-Game`
- **SHA:** `5b35d6ab05eea6aefa8afa6c5c23eece85f1a9e2` (MIT, Edward Dunn)
- **RNG/Clock:** 6 `Math.random()`, 0 `Date.now()`/`new Date`/`performance.now()`/`rAF`, 5 timers.
- **Check:** `Game.js` passes `node --check` (1/1). Timer-driven DOM platformer (`pass_syntax_requires_dom_timers`).

### 6. `atenaraeisi/terminal-rogue`
- **SHA:** `d9af3a4196bb956cdd22b3dd41a79588aef6c6e1` (MIT)
- **RNG/Clock:** 93 `rand()`, 1 `srand()`, 10 `time()`, 57 `sleep`/`usleep`, 31 `getch()`.
- **Check:** 7/8 `.c` files pass `clang -fsyntax-only -std=gnu11 -Wno-deprecated-non-prototype`; `menu.c:124:13` fails with `error: expected expression` (GCC/Linux C extension + `ncursesw` dependency).
