# Upstream Metadata: `ext_py_nine_mens_morris`

- **Repository:** https://github.com/rajko-z/nine-mens-morris-python
- **Commit SHA:** `2ffa20b9baf4d2aed985552d03910ace299a121e`
- **License:** MIT (`Copyright (c) 2020 rajko-z`) — copied verbatim to `UPSTREAM_LICENSE`
- **Language:** Python 3 (stdlib only, zero DOM/GUI dependencies)
- **Batch Screen:** External Repo Smoke Screen Batch 61 (`PASS_CORE`)
- **Vendored Files:** `upstream/global_config.py`, `upstream/state.py`, `upstream/heuristic_state_functions.py`
- **Adapter Integration:** Directly imports and executes upstream `global_config.py`, `state.py` (`State` and its move/mill generators), and `heuristic_state_functions.py` (`evalute`, piece/mill/closure helpers) with zero wall-clock cutoffs for strict determinism.
- **Policies Compared (Black `'B'` vs fixed deterministic White `'W'` depth-2 alpha-beta opponent):**
  - `baseline`: `baseline_greedy_depth1` — deterministic depth-1 greedy heuristic using upstream `evalute(state, phase)`.
  - `tas`: `tas_alphabeta_depth3` — deterministic depth-3 alpha-beta search with mill-chain resolution and deterministic heuristic move ordering using upstream `State` and `evalute(state, phase)`.
