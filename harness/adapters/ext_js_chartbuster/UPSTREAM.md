# Upstream: `mxthevs/chartbuster`

- **Repository:** `mxthevs/chartbuster` (GitHub)
- **Pinned Commit SHA:** `c79b8b3ffefe6ecc4c18924a55e142c7e9551686`
- **License:** MIT License (verified in `LICENSE`; bundled fonts/docs under OFL-1.1 / CC-BY-4.0 are not loaded)
- **Remote Checkout Reused (`pro5kvrdma2`):** `/tmp/open-tas-ext-batch22/chartbuster`
- **Core ES Modules Imported Unmodified:**
  - `strum-lang/src/strum.js` (`Strum.compile`, `Strum.chart`, `Strum.LEVELS`)
  - `src/game/rules.js` (`RULES`)
  - `src/game/run.js` (`Run`)
  - `src/game/scoring.js` (`fullScore`, `summarize`)

## Determinism Contract

- Song timelines and playable note charts are compiled directly from upstream code-written `.strum` files via `Strum.compile` and `Strum.chart` with zero source modifications.
- Gameplay runs headlessly through `new Run({ song, notes, options: { bot: false, fail: true }, sound, effects })` with a synthetic monotonic clock at `1000 Hz` (`1 ms` tick step, `dt = 0.001 s`, `t = tick / 1000`).
- Zero wall-clock timers, zero RNG, zero DOM/canvas, zero Web Audio context, and `bot: false`.
- Action token format (sorted chronologically; same-tick order `R`, `T`, `S`):
  - `"T:<lane>:<tick_ms>"` — `run.tap(lane, tick_ms / 1000)`
  - `"R:<lane>:<tick_ms>"` — `run.release(lane, tick_ms / 1000)`
  - `"S:<tick_ms>"` — `run.startPower()`
- Timing windows from `RULES`: `window = 0.10 s`, `sharp = 0.04 s` (Perfect judgment), `bounce = 0.05 s`, `letGo = 0.12 s`.
- Scoring: `notePoints = 50`, `holdPoints = 25/beat`, multiplier `1x..4x` (up to `8x` during Star Power; `starReady = 0.5`, `phraseStar = 0.25`, `starBeats = 32`).
- Two representative Expert (5-lane) tracks verified with double-run SHA-256 hashes: `ode-to-joy` and `toccata-and-fugue` (`[BOSS]`).
