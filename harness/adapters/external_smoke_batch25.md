# External Smoke Test — Batch 25 (PURE TRUE-TAS)

- **Host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, Python `3.10.12`, zero GPU, zero Mac CPU load)
- **Workspace:** `pro5kvrdma2:/tmp/open-tas-ext-batch25`
- **Fetch method:** `codeload.github.com` tarball via `curl` + exact 40-char HEAD SHA read from tar `pax_headers.comment` (GitHub REST core API was `0/60` on the shared egress IP; Search API used for discovery; no `git clone`).
- **Dedup:** Checked against `353` known repo slugs across `data/*.json`, `harness/adapters/external_smoke*.json` (batches 2–23), and `pro5kvrdma2:/tmp/open-tas-ext-batch24/candidates.json`. **0 collisions.**

## Batch 25 Candidates (All Verified Root `LICENSE` = MIT)

| Rank | Repo | Genre | Pinned SHA | Syntax Check | Runtime / Unit Smoke | RNG / Clock Audit | Tier |
|---|---|---|---|---|---|---|---|
| 1 | `JohannesRabauer/time-loan` | Time-dilation bullet-hell | `84b152ed7f` | 23/23 JS pass | **38/38 `node --test` pass** (7.3s) + **byte-identical 180-tick replay** | `TICK` + decoupled `rules.js`, 78 seeded refs | **Immediate TRUE-TAS** |
| 2 | `Cliftan/bias-beat` | 4K/7K VSRG rhythm | `55dbc58f1b` | 29/29 JS pass | **51/51 `node --test` pass** (414ms, headless core) | Clean `src/core/logic.js`; 6 `Math.random` | **Immediate TRUE-TAS** |
| 3 | `qn5530/phoenix-infinity` | Retro TI-83 Phoenix shmup | `6281cb7151` | 3/3 JS pass | Static audit only (1,747 LOC) | Gameplay uses **mulberry32 `rnd()`**; 17 `Math.random` are cosmetic/audio only | **Immediate TRUE-TAS** |
| 4 | `JohannesRabauer/twang` | Physics/timing arcade | `5d8f7f953c` | 18/18 JS pass | **33/33 `node --test` pass** (6.6s) | Clean `rules.js` (`DT`, `BEATS`, `bots-report.mjs`) | **Immediate TRUE-TAS** |
| 5 | `theRenard/bulletml-ts` | BulletML danmaku engine | `f7fd7aa108` | 2/2 JS pass (TS src) | Needs TS build + player wrapper | **0 `Math.random`, 0 `Date.now`**, 40 seeded refs | Engine wrapper needed |
| 6 | `virtuanista/retro-fantasy-shooter` | Retro horizontal shmup | `0ebfd9bd3d` | 15/15 JS pass | Static audit only (3,280 LOC) | 32 `Math.random`, modular `js/` split | Needs RNG/DOM stub |

## Top 4 Immediate TRUE-TAS Recommendations
1. **`JohannesRabauer/time-loan`** — Zero-dep ES modules, pure `public/js/rules.js`, 38/38 passing tests, and verified byte-identical 180-tick headless replay (`state_bytes=3336`).
2. **`Cliftan/bias-beat`** — 4K/7K osu!mania/Quaver-style VSRG rhythm game whose core engine and beatmap parsers pass 51/51 pure headless Node tests in 414ms.
3. **`qn5530/phoenix-infinity`** — Ultra-compact (1,747 LOC) retro arcade shmup with built-in deterministic **mulberry32** gameplay PRNG; only needs minimal canvas/audio stubs.
4. **`JohannesRabauer/twang`** — Zero-dep ES module physics/timing game with 33/33 passing tests and bundled `tools/bots-report.mjs`.

*(Bonus verified MIT repo inspected: `vihithr/JSIdleShmup`, SHA `8b13939444`, 20/20 JS pass — excluded from top 6 due to 31.4k LOC footprint and `@tensorflow/tfjs` dep.)*
