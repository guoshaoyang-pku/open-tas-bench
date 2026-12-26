# Upstream Metadata: `ext_py_billiards`

- **Repository**: https://github.com/markus-ebke/python-billiards
- **Commit SHA**: `c2569e3acc50e91649a0c308ffc32f56b4a391ef`
- **License**: MIT (`upstream/LICENSE`, Copyright (c) 2024 Markus Ebke)
- **Smoke Status (Batch 53)**: `PASS_WITH_SHIM`
- **Upstream Physics Core**: `upstream/src/billiards/{__init__,obstacles,physics,simulation}.py` (2D exact-collision elastic billiards engine with double-double timestamps; optional visualization modules unused)

## Headless / Shim Notes

- `numpy_shim.py` provides a minimal pure-Python stdlib shim covering the exact `numpy` subset used by `src/billiards/` (`float64`, `int64`, `ndarray` with `.size`, `.ndim`, `.shape`, `.dtype`, `.dot`, `.copy`, `.tolist`, `.argmin`, `.max`, `.min`, row-broadcast `__setitem__`, tuple-safe `_infer_dtype`, element-wise `_rbinop`, `array`, `asarray`, `empty`, `subtract`, `append`, `any`, `flatnonzero`, `linalg.norm`).
- Loaded automatically into `sys.modules["numpy"]` only when `numpy` is not installed (e.g. system Python 3.10.12 on `pro5kvrdma2`).
- Zero RNG calls are invoked during simulation or search; all 8 scenarios and 16 replays are 100% deterministic (`verified_double_run: true`, exact hash match across runs).

## Benchmark Summary (`pro5kvrdma2`, Python 3.10.12, `nice -n 10`, zero GPU)

- **Scenarios**: 8 deterministic billiards/pool trick-shot & multi-ball target scenarios (`s01`–`s08`, 17 total target balls)
- **Agents**: `baseline_straight_line` (naive direct aim at nearest target, speed `2.0`) vs `tas_coarse_to_fine` (48-angle coarse grid × 2 speeds + analytical aim fan + 2-round local refinement using exact upstream lookahead)
- **Solved**: Baseline `2/8` vs TAS `5/8`
- **Targets potted**: Baseline `3/17` (`17.6%`) vs TAS `14/17` (`82.4%`)
- **Double-run match**: `16/16` (`100%`)
