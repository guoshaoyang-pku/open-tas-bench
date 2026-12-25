# Upstream: `ctbot000/rhythm-game`

- **Repository:** https://github.com/ctbot000/rhythm-game
- **Pinned Commit SHA:** `1a42d2e082cdf3890b4fca886484973db49df0e2`
- **License:** MIT License (verified in `LICENSE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch5/rhythm-game`
- **Core ES Modules Imported Unmodified:**
  - `js/songs.js` (`SONGS`, `renderSong`)
  - `js/chart.js` (`buildChart`, `difficultyById`, `JUDGE`, `MISS_WINDOW`, `judgeFor`, `comboMultiplier`, `noteValue`, `gradeFor`)
  - `js/audio.js` (transitive `midi` import only; no Web Audio context created)

## Determinism Contract

- Song timelines and playable note charts are generated directly via the upstream ES modules `renderSong(song)` and `buildChart(song, rendered, difficultyId)` with zero source modifications.
- Timing and hit-judgment replay evaluation in `adapter.mjs` runs headlessly at `1000 Hz` (`1 ms` tick precision) with zero wall-clock timers, zero `AudioContext`, and zero DOM/canvas dependencies.
- Judgment, hold-note, combo multiplier, life gauge, accuracy, grade, `fullCombo`, `allPerfect`, and `1,000,000`-normalized score math mirror `js/game.js` directly:
  - `LIFE_MAX = 100`, `HOLD_TICK_GRACE = 0.12` s
  - Windows from `JUDGE`: `PERFECT <= 45 ms`, `GREAT <= 90 ms`, `GOOD <= 140 ms`, `MISS <= 190 ms`
  - Hold completion awards `JUDGE.PERFECT.value * 0.5 * comboMultiplier(combo)` and `+0.5` life; early hold release resets combo, increments `holdBreaks`, and deducts `2.5` life.
  - Song ends with `'finished'` after `chart.duration + 1.6` s, or `'failed'` when `life <= 0` (unless `noFail: true`).
- Action token format (sorted chronologically):
  - `"P:<lane>:<tick_ms>"` — lane press (`0..3`) at `tick_ms / 1000` seconds
  - `"R:<lane>:<tick_ms>"` — lane release (`0..3`) at `tick_ms / 1000` seconds
- Baseline policy uses a seeded Mulberry32 PRNG (`seed=42`) to apply deterministic timing jitter and occasional misses; perfect/auto-play solver emits exact-tick presses and hold releases for every note.
