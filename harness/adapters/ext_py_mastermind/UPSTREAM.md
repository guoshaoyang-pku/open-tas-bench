# Upstream Attribution — `ext_py_mastermind`

- **Repository**: `kweimann/mastermind` (https://github.com/kweimann/mastermind)
- **Commit SHA**: `c1d12035f8064dd5ef4438e5526e32577b7d4969`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2018 Kuba Weimann)
- **Engine**: Pure Python 3 stdlib (`upstream/mastermind.py`, unmodified; uses `MastermindGameUtils`, `_auto_feedback`, and `_is_guess_correct`)
- **Feedback Semantics**: Exact upstream positional feedback (`b` = right color & position, `w` = guessed color appears in secret code, `.` = color absent), preserved verbatim from `upstream/mastermind.py`.
- **Metric**: `guesses_to_solve (minimize guesses; exact secret match = solved)` (`higher_is_better: false`, `max_guesses = 10`)
- **Solvers** (100% deterministic, zero RNG):
  - Baseline: `baseline_first_consistent` (lexicographically first remaining consistent candidate each turn)
  - Optimal TAS: `tas_knuth_minimax` (Knuth minimax minimizing worst-case remaining feedback bucket size; exact color-symmetry restricted-growth representatives on turn 1; full `all_codes` search for `|S| <= 2000` or `|remaining| <= 250`, remaining-set minimax otherwise)
- **Scenario Suite**: 8 curated deterministic secret-code scenarios spanning 4-peg/6-color (unique & duplicate configs), 4-peg/8-color (unique), 5-peg/6-color (unique), and 5-peg/6-color (duplicates allowed, 7,776 codes).
- **Verification**: All 16 replays (8 scenarios x 2 policies) were generated and double-run verified for 100% deterministic `determinism_hash`, `actions_sha256`, and `state_sha256` on `pro5kvrdma2` (Python 3.10.12, `nice -n 10`, zero GPU, `/dev/shm/mastermind_work` cleaned after run).
