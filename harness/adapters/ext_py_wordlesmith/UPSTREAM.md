# Upstream Metadata: `ext_py_wordlesmith`

- **Repository:** https://github.com/adityakmehrotra/wordlesmith
- **Commit SHA:** `09f86eb9182b59a20d3ac1f2506bd253fabfd35d`
- **License:** MIT (`Copyright (c) 2026 Aditya Mehrotra`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3.10+ (zero external runtime dependencies; pure stdlib)
- **Batch Screen:** External Repo Smoke Screen Batch 68 (`PASS_CORE`)
- **Vendored Files:** `upstream/wordlesmith/` (unmodified verbatim copy of `src/wordlesmith/`, including `data/curated_answers.txt`, `data/valid_words.txt`, and `data/openings.json`)
- **Adapter Integration:** Executes every Wordle game directly through unmodified upstream `wordlesmith.game.GameState`, `wordlesmith.feedback.feedback`, `wordlesmith.feedback.pattern_to_string`, and `wordlesmith.words.load_curated_answers` across 8 diverse 5-letter target words from the curated 2,315-word answer set.
- **Policies Compared:**
  - `baseline`: `baseline_first_consistent` — deterministic baseline that picks the alphabetically first candidate consistent with all prior feedback (`state.candidates[0]`).
  - `tas_solver`: `tas_entropy_minimax` — deterministic Shannon entropy + minimax solver using upstream `wordlesmith.strategies.entropy.EntropyStrategy`, `wordlesmith.strategies.minimax.MinimaxStrategy`, `wordlesmith.strategies.base.pattern_counts`, and shipped `openings.json` (`arise` on turn 1 for `curated` answers pool), minimizing worst-case remaining bucket size with maximum Shannon entropy tie-breaking.
