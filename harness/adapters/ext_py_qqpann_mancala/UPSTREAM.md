# Upstream Metadata: `ext_py_qqpann_mancala`

- **Repository:** https://github.com/qqpann/Mancala
- **Commit SHA:** `3e12b8330515f067ae4e758d1ac5c72df5320e99`
- **License:** MIT (declared in `pyproject.toml`: `license = "MIT"`, author `Qiushi Pan <qiu.gits@gmail.com>`) — recorded in `UPSTREAM_LICENSE`
- **Language:** Python 3 (zero third-party runtime deps via stdlib shims for optional `gym`/`numpy`)
- **Batch Screen:** External Repo Smoke Screen Batch 65 (`PASS_WITH_SHIM`)
- **Vendored Files (unmodified):** `upstream/mancala/rule.py`, `upstream/mancala/mancala.py`, `upstream/mancala/state/base.py`, `upstream/mancala/agents/{base,random,max,exact,minimax,negascout}.py`
- **Shims (in `adapter.py` only):** Minimal stdlib shims for `gym`, `numpy` (`_MiniArray`, `zeros`, `concatenate`, `int32`, `float16`), and package namespace shims for `mancala`, `mancala.state`, and `mancala.agents` (skipping optional `torch`/`pandas` imports in upstream `__init__.py`).
- **Policies Compared (8 deterministic Kalah/Mancala scenarios across opening/early/midgame, alternating P0/P1, vs fixed deterministic upstream `MiniMaxAgent` depth-2 opponent):**
  - `baseline`: `baseline_max` — upstream `MaxAgent` (greedy immediate store gain).
  - `tas_solver`: `tas_minimax_depth4` — upstream `MiniMaxAgent` (alpha-beta pruning at depth 4).
