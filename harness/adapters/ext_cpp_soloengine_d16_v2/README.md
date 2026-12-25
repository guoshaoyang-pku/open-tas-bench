# `ext_cpp_soloengine_d16_v2`

Standalone adapter package for the patched `SoloEngine_drop_razor` (`Solo 2.2.0` + 4-hunk `search.cpp` fix), verified **10/10 solved at fixed depth 16** (`Hash=32`, `Threads=1`, `0` timeouts, `10/10` double-run SHA-256 deterministic match).

This directory is completely separate from the unmodified `harness/adapters/ext_cpp_soloengine_d16/` baseline (8/10 at d16, missing `wac002_hard_rook_sac` and `lucena_endgame`).

## Files

- `search_drop_razor.patch` — Exact `diff -u` against upstream `SoloEngine/search.cpp` (`a1df7595d970247f541db9df4cab7f6cb218c5f4`).
- `summary_d16.json` — Verbatim double-run verification summary from `pro5kvrdma1:/tmp/soloengine_work/exp_restore/r_drop_razor_d16/summary_d16.json`.
- `run_and_verify.py` — Generates canonical schema v1.0 replay JSONs (`submissions/runs/ext_cpp_soloengine_d16_v2_<id>.json`) from `summary_d16.json`, or re-runs live UCI verification when invoked with `--binary <path>`.
- `UPSTREAM.md` — Upstream provenance, build flags, patch notes, and binary SHA-256.

## Replay Emission & Live Re-Verification

Emit canonical replay JSONs from the verified `summary_d16.json` (zero CPU):

```bash
python3 harness/adapters/ext_cpp_soloengine_d16_v2/run_and_verify.py --from-summary
```

Re-run live double-run verification on a Linux host with the compiled binary (e.g. `pro5kvrdma1` with `nice -n 10`):

```bash
nice -n 10 python3 harness/adapters/ext_cpp_soloengine_d16_v2/run_and_verify.py \
  --binary /tmp/soloengine_work/exp_restore/SoloEngine_drop_razor/Solo \
  --depth 16 --hash-mb 32 --timeout 20
```
