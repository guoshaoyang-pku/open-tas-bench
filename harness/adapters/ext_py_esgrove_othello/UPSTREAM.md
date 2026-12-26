# Upstream Metadata: `ext_py_esgrove_othello`

- **Repository:** https://github.com/Esgrove/othellogame
- **Commit SHA:** `c642317f568c2528e58027864061969601c0e7df`
- **License:** MIT (`Copyright (c) 2019-2026 Akseli Lukkarila`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib-only at runtime via minimal in-memory shims; upstream targets Python 3.15 + `colorama`)
- **Batch Screen:** External Repo Smoke Screen Batch 67 (`PASS_WITH_SHIM`)
- **Vendored Files:** `upstream/othello/__init__.py`, `upstream/othello/board.py`, `upstream/othello/models.py`, `upstream/othello/colorprint.py`, `upstream/othello/settings.py` (unmodified verbatim copies)
- **Runtime Shim (in `adapter.py` only, vendored files untouched):**
  - Provides a minimal stdlib `colorama` stub (`init`, `Fore`, `Style`) and `enum.StrEnum` fallback on Python < 3.11.
  - Injects `from __future__ import annotations` in memory when loading `othello.models` on Python < 3.14 so PEP 649 self-referential return annotations (`-> Disk`, `-> Step`, `-> Square`) compile on Python 3.10+.
- **Adapter Integration:** Executes every game turn directly through upstream `othello.board.Board` (`possible_moves`, `place_disk`, `_player_scores`, `result`, `log_entry`) across 8 deterministic 4-ply Othello openings (Black agent vs fixed deterministic White depth-2 alpha-beta opponent).
- **Policies Compared:**
  - `baseline`: `baseline_greedy_flips` — upstream's default deterministic greedy heuristic (`moves[0]`, maximizing immediate flipped disks with ascending-square tie-breaking per `Move.__lt__`).
  - `tas_solver`: `tas_alphabeta_depth4` — deterministic depth-4 alpha-beta negamax solver with transposition table, Othello positional weight matrix (corners/X-squares/C-squares/edges), mobility and corner-control heuristics, and exact endgame disk-difference search (<= 8 empty squares).
