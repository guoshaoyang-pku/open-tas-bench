# Upstream Metadata: `ext_py_corpnewt_mastermind`

- **Repository:** https://github.com/corpnewt/Mastermind
- **Commit SHA:** `dfcebb239febc948819e5540ca64e1a4fd57eea3`
- **License:** MIT (`Copyright (c) 2020 CorpNewt`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3.10+ (zero external runtime dependencies; pure stdlib)
- **Batch Screen:** External Repo Smoke Screen Batch 69 (`PASS_CORE`)
- **Vendored Files:** `upstream/` (unmodified verbatim copy of `Mastermind.py`, `Scripts/__init__.py`, `Scripts/utils.py`, `LICENSE`, `README.md`)
- **Adapter Integration:** Imports and instantiates unmodified upstream `Mastermind` (`Mastermind.py`) directly, setting `num_pegs = 4`, `max_guesses = 10` (Medium Game: 6 colors, $6^4 = 1296$ codes), and evaluating every guess against the secret via unmodified upstream `Mastermind.check_guess(guess, sequence)`.
- **Policies Compared:**
  - `baseline`: `baseline_first_consistent` — deterministic baseline that picks the lexicographically smallest code consistent with all prior upstream `check_guess` feedback (`remaining[0]`).
  - `tas_solver`: `tas_knuth_minimax` — deterministic Knuth minimax solver minimizing worst-case remaining bucket size (with Shannon entropy and in-remaining tie-breakers; guaranteed $\le 5$ guesses across all 1,296 codes).
