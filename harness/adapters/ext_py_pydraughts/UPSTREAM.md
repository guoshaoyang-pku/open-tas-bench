# Upstream Metadata: `ext_py_pydraughts`

- **Repository:** https://github.com/AttackingOrDefending/pydraughts
- **Commit SHA:** `3277325ccc17cca75e46da454dc7fb8c0c32150b`
- **License:** MIT (`Copyright (c) 2021-2024 Ioannis Pantidis`) — copied verbatim to `UPSTREAM_LICENSE`
- **Third-Party Attribution:** `upstream/other_licenses/` retained verbatim from upstream repository
- **Language:** Python 3 (stdlib only for vendored `draughts.core` + `draughts.convert`, zero DOM/GUI dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 64 (`PASS_CORE`)
- **Vendored Files:** `upstream/draughts/__init__.py`, `upstream/draughts/convert.py`, `upstream/draughts/core/*.py`, `upstream/other_licenses/*`
- **Adapter Integration:** Directly imports and executes upstream `draughts.Board`, `Move`, `WHITE`, and `BLACK` across 5 International Standard (10x10) and 3 Italian (8x8) draughts positions (both variants have consistent `WHITE=2` bottom, `BLACK=1` top numbering matching `Board.turn`, `Board.winner()`, and `Board.fen` verbatim; the upstream `english` variant has an internal `player` 1/2 flip when parsing FEN strings, so it is avoided here without modifying upstream code).
- **Policies Compared (White `W=2` vs fixed deterministic Black `B=1` depth-2 alpha-beta opponent):**
  - `baseline`: `baseline_greedy_depth1` — deterministic 1-ply greedy material + mild advancement evaluation.
  - `tas`: `tas_alphabeta_depth3` (10x10 standard opening/tactical/midgame/flying-kings) / `tas_alphabeta_depth4` (10x10 endgame king hunt & all 8x8 italian positions) — deterministic alpha-beta search with positional evaluation (material, advancement, center control, back-rank guard, edge penalty, mobility, trade incentive) and deterministic capture-first move ordering.
