# Upstream Metadata: `ext_py_stuartsul_omok`

- **Repository:** https://github.com/StuartSul/five-in-a-row
- **Commit SHA:** `bf6c1bb35f1e9947383f75af05a0828a32299e3c`
- **License:** MIT (`Copyright (c) 2020 Hyoung Uk "Stuart" Sul`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib only for vendored `omok.core`, zero DOM/GUI/numpy dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 64 (`PASS_WITH_SHIM`)
- **Vendored Files:** `upstream/omok/__init__.py`, `upstream/omok/core/__init__.py`, `upstream/omok/core/board.py`, `upstream/omok/core/rules.py`, `upstream/omok/core/traces.py`
- **Adapter Integration:** Directly imports and executes upstream `omok.core.board.Board` and `omok.core.rules.Rules` verbatim (zero modifications to upstream files) across 8 deterministic square Omok/Gomoku starting positions (`9x9`, `11x11`, and `13x13`). Square dimensions are used because upstream `Rules.count()` bounds-checks `_j >= height` rather than `_j >= width`; using `width == height` ensures exact, unmodified upstream legality and exact-5 win detection (`== 5`).
- **Policies Compared (Black `B` vs fixed deterministic White `W` depth-2 alpha-beta opponent):**
  - `baseline`: `baseline_greedy_depth1` — deterministic 1-ply greedy pattern evaluator (immediate move scoring without multi-ply fork/threat lookahead).
  - `tas`: `tas_alphabeta_depth3` — deterministic depth-3 alpha-beta search with threat-aware pattern evaluation, exact-5 handling, and deterministic candidate move ordering.
