# External Smoke Test — Batch 22 (PURE TRUE-TAS)

- **Generated:** `2026-12-25T08:32:00-08:00`
- **Execution host:** `pro5kvrdma2` (`nice -n 10`, Node `v22.24.0`, `gcc 11.4.0`, zero GPU, zero Mac CPU load)
- **Workspace:** `pro5kvrdma2:/tmp/open-tas-ext-batch22`
- **Deduplication:** Checked against `332` repo slugs across `data/*.json` and `harness/adapters/external_smoke*.json` (batches 1–21, including `jcaldwell-labs/tario`, `ZazaGdev/night-rally`, `jplenio/skybobble`, `Tombarr/kaios-frogger`, `WXFffff666/stg-game`, `mrigankad/saltline`). **0 duplicates found.**
- **Fetch note:** `git clone` hit a `gnutls_handshake()` TLS error against the local proxy on `pro5kvrdma2`, so repos were pinned via GitHub API HEAD SHA and fetched as exact-SHA codeload tarballs via `curl`.

## Summary Table

| Repo | Genre | Lang | License | Pinned SHA | Syntax / Tests | Determinism / RNG-Clock | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `idocohenman-del/driftlight` | 2D precision platformer (9 levels) | JS | MIT (`LICENSE`) | `01b4e8ed3918` | 7/7 `node --check`; `autoplay-node.js` cleared 9/9 (0 deaths) | 0 RNG/clock in `src/sim.js`; 2x SHA-256 identical (`c8a54847...`) | **pass_headless_deterministic** |
| `Borealiscodes/Mitakihara-Labyrinth-Arcade` | Zero-float Q16.16 60 Hz bullet-hell shmup | JS | MIT (`LICENSE`) | `7920301a7803` | 8/8 `node --check`; `node --test` 5/5 (87.3 ms) | 0 RNG/clock in `core`+`physics`+`entities`; 2x SHA-256 identical (`73eae7b9...`), input-sensitive (`4c8542e7...`) | **pass_headless_deterministic** |
| `mxthevs/chartbuster` | Rhythm / timing game (code-written songs) | JS | MIT (`LICENSE`) | `c79b8b3ffefe` | 88/88 `node --check` | 0 RNG/clock in `src/game/` (`rules`, `run`, `scoring`); rAF/`performance.now` isolated in `src/screens/` | **pass_static_core_clean** |
| `zynthlabsio/apex-ascent` | One-screen precision platformer (12 stages) | JS | MIT (`LICENSE`) | `01b2662f0dc8` | 3/3 `node --check` | 0 RNG/clock in `physics.js` + `levels.js`; particles/endless seed isolated in `game.js` | **pass_static_core_clean** |
| `gcgarriga/apollo-docking-game` | Physics spacecraft docking / lander | JS | MIT (`LICENSE`) | `c356dbf9397c` | 6/6 `node --check` | `game.js` uses `Date.now()` and `Math.random()`; needs `initialState` + shims | **pass_syntax_needs_shim** |
| `dprevoznik/splitshift` | GBC arena-cutting arcade game | C | MIT (`LICENSE`) | `17197c0565ab` | 0/13 `gcc -fsyntax-only` | Missing `gb/gb.h` and `gb/cgb.h` (GBDK) | **blocked_missing_gbdk_dep** |

## Top 4 Immediate TRUE-TAS Adapter Candidates

1. **`Borealiscodes/Mitakihara-Labyrinth-Arcade`** — Pure immutable Q16.16 fixed-point 60 Hz bullet-hell kinematics with injected `rngNext`, 5/5 built-in tests, and verified bit-exact double-run + input sensitivity. Best shmup architecture seen so far.
2. **`idocohenman-del/driftlight`** — Decoupled `src/sim.js` precision platformer (wall jump, 8-way dash, coyote time, springs, moving platforms) with existing headless `tests/autoplay-node.js` clearing all 9 levels at 0 deaths and bit-exact double-run stdout hash.
3. **`mxthevs/chartbuster`** — Clean 88-file rhythm/timing game with zero RNG/clock in `src/game/` (`rules.js`, `run.js`, `scoring.js`); feed synthetic monotonic clock timestamps for frame-exact note-hit TAS.
4. **`zynthlabsio/apex-ascent`** — Minimal 3-file one-screen precision platformer (`physics.js`, `levels.js` completely free of RNG/clock) with 12 machine-verified fixed stages.
