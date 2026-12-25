# External Smoke Test — Batch 41

- **Generated**: `2026-12-25T20:54:00Z`
- **Host**: `pro5kvrdma2` (`nice -n 10`, zero GPU, never touched `pro5kvrdma6`)
- **Toolchain**: Node `/tmp/open-tas-bench-env/node-v22-linux-x64/bin/node` (`v22.24.0`), `g++`/`gcc 11.4.0`, `Python 3.10.12` (no `cmake`/`cargo`/`pytest` on host)
- **Fetch flow**: Lightweight `git clone --depth 1 --single-branch` on `MacBook-Pro-3.local` → slim tarballs (excluding `.git`, `node_modules`, `*.mp4`, `*.mov`, `*.avi`, `*.webm`) `scp` to `pro5kvrdma2:/tmp/open-tas-ext-batch41` → Mac temp dir deleted immediately.
- **Dedup baseline**: Checked against `data/games.json` (323 games) and all 37 prior `external_smoke_batch*.json` files (471 unique GitHub `owner/repo` pairs). Strictly excluded Snake.

## Passing Candidates

| Rank | Repo | Commit | License | Language | Genre | Tests / Smoke | Build / Bundle | Determinism Audit Notes |
| ---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `vercel-labs/arcade` | `1c9ad295` | MIT | TypeScript | 3D ASCII multi-game suite & harness (Chess, Poker, Islanders) | **973 passed, 0 failed, 0 skipped** (10 suites, 24.04s) | `npm install --ignore-scripts` (24 pkgs, 5s) | **CLEAN**: **0** clock/DOM hits in `src/rules/`; `chess/` 0 RNG hits; `islanders/` & `poker/` take injectable `rng` |
| 2 | `joaoh82/coffee-under-fire` | `e2b571a2` | MIT | TypeScript | Tactical combat & recorded-decision replay | **122 passed, 0 failed, 1 skipped** (2.15s) | `tsc --noEmit` (exit 0) | **CLEAN**: **0** `Math.random`/`Date.now`/`performance.now`/DOM hits in `packages/` |
| 3 | `sebastiancarlos/hacker-fables-game` | `fb845e55` | MIT | TypeScript | Turn-based Vim roguelike (seed + input-key replay) | **364 passed, 0 failed, 1 skipped** (34 suites, 14.16s) | `npm install --ignore-scripts` | **CLEAN**: **0** clock/DOM hits in core; single injectable seed default at `src/game/game.ts:122` |
| 4 | `isaac-mason/tumble` | `ddc02393` | MIT | C++20 | Deterministic 3D rigid-body physics engine (zero deps, no stdlib/exceptions/RTTI) | **90-step double-run EXACT_EQ** (`asleep at y=0.480`) | `g++ -std=c++20 -O2 -ffp-contract=off -DTUMBLE_SIMD_NONE` (exit 0, 1 `.cpp`) | **CLEAN**: **0** RNG/clock/platform/graphics hits in `tumble/` |
| 5 | `Borealiscodes/Cosmic-Ballet-Traversal` | `20aed182` | MIT | JavaScript | 60 Hz Q16.16 fixed-point Verlet traversal & action physics | **3/3 passed** (112 ms) + **600-tick double-run EXACT_EQ** (`a44d191bae567eb4`) | Zero-dep Node v22.24.0 | **CLEAN**: **0** RNG/clock/DOM hits in `src/ballet-physics.js` |
| 6 | `Shik3i/KoalaTower` | `08d85d27` | MIT | TypeScript | Cyber sci-fi tower defense (`src/lib/game/`) | **499/499 passed** (24/24 files, 592 ms); full suite 43/51 files (624/660) | `npm install --ignore-scripts` (136 pkgs, 2s) | **PASS_CORE**: `runRng.ts` supports injectable seeded RNG; `GameEngine.ts:520-530` uses `Math.random` only for particles; 8 server tests need optional `better-sqlite3` |
| 7 | `komeilmehranfar/sudoku-core` | `7fe225d0` | MIT | TypeScript | Deterministic Sudoku generator & 31-technique step solver | **Double-run EXACT_EQ** (`generate("L4", {seed:42})` + `solve()` 56 steps) | `tsup`: CJS `117.51 KB`, ESM `117.03 KB`, DTS (`<1s`) | **CLEAN**: `mulberry32(seed >>> 0)` when seeded; `Date.now()` only for optional `timeoutMs` guard (full `jest --runInBand` stopped after >60s on heavy generation tests) |

## Excluded During Screening
- `hobbyquaker/gigabash` (`cde14a19`, AGPL-3.0-or-later, TS) — excluded for license (not MIT/Apache-2.0/BSD).
- `bferg314/swords-and-arrows` (`d80bbb56`, TS) — no `LICENSE` file or license field in `package.json`.
- `GareBear99/ThingsHappening` (`0a7e49db`, JS) — no `LICENSE` file.
- `NtokozoMkhwanazi/RTT-engine-` (`e3a9ffe0`, MIT, C++17) — requires missing system headers on `pro5kvrdma2` (`/usr/include/eigen3`, `/usr/include/jsoncpp`, `/usr/include/gtest`, `/usr/include/vulkan`).
- `celaldrg/space-shooter` — `git clone` failed (`repository not found`).
- Duplicates skipped prior to clone (9): `brennengreen/rabbit-hole`, `hellojanpacan/hayao-js`, `ZoliQua/Space-Invaders-Game`, `zanwei/ball-model-picker`, `BadCodesGG/pixel-forge`, `phaethix/polished-arcade-shooter`, `StarKnightt/Pixel-Quest`, `code-yeongyu/wobble-rush-3d`, `braedonsaunders/parlour`.
