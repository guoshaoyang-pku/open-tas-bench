# `ext_cpp_mss_engine`

Adapter for `SigmaSagittari/mss-engine` (Batch 43 #8, commit `3407b0271d5fc4a03ec7763abbc0b31e3a6994f9`).

## License & Provenance
- **Upstream repository**: `SigmaSagittari/mss-engine`
- **Commit SHA**: `3407b0271d5fc4a03ec7763abbc0b31e3a6994f9` (`2026-12-23 11:25:40 +0800`)
- **License**: MIT License (`Copyright (c) 2026 SigmaSagittari`)
- **Build**: `g++ (Ubuntu 11.4.0-1ubuntu1~22.04) 11.4.0 -std=c++20 -O2 -pthread -Icode` on `pro5kvrdma2` (`nice -n 10`, zero GPU).
- **Determinism**: Uses upstream deterministic `splitmix64` RNG (`U128{seed, 0}`) and single-threaded `mss::winrate::BruteForce` (`threads=1`, `layoutLimit=10000`, `cacheMemoryLimit=64 MiB`). Zero `Math.random` / `Date.now`.

## Files
- `harness.cpp` — Standalone C++20 runner and deterministic replay verifier (`run` / `replay` modes) linking upstream `game/`, `core/algorithm/`, `algo/probability_engine/`, and `algo/winrate_engine/`.
- `run_and_verify.py` — Runs 9 deterministic boards × 3 agents (`baseline_safe_scan`, `tas_winrate_lowrisk`, `tas_winrate_anytime`), checks double-run SHA-256 equivalence and fresh `mss::Game` action-by-action replay equivalence, writes `submissions/runs/ext_cpp_mss_engine_*.json`, and records a 50-seed Expert aggregate benchmark.
- `summary.json` — Full run matrix, SHA-256 hashes, and 50-seed Expert benchmark results.

## Agents
- `baseline_safe_scan`: Clears basic and probability-deduced safe cells via `mss::winrate::Safe::recommend`; when forced to guess, clicks the first unrevealed `Hidden`/`ForcedSafe` cell in row-major order.
- `tas_winrate_lowrisk`: Uses `mss::WinRate::recommend` (`Safe` → exact `BruteForce` endgame takeover → `LowRisk` safety maximization).
- `tas_winrate_anytime`: Uses `mss::WinRate::recommend` with `AnytimeSearch` (`rootWidth=6, secondWidth=4, deeperWidth=2, templatePrefix=4, recommendationBudget=600`) + exact `BruteForce`.

## Action Encoding & Metric
- Actions: `[x, y]` (column, row) passed to `mss::Game::play(x, y)`.
- Primary metric: `safe_revealed_count` (`higher_is_better: true`).
- `determinism_hash`: SHA-256 over board dimensions, mine count, seed, actual post-`generate` seed, opening cell, final state, `solved`, `clicks`, `safe_revealed`, `remaining_safe`, `actions`, and per-step `outcomes`.

## Expert 50-Seed Aggregate Benchmark (16×30, 99 mines, open `(15, 8)`, seeds 1..50)
| Agent | Wins / 50 | Win Rate | Mean Safe Revealed | Mean Clicks |
| --- | ---: | ---: | ---: | ---: |
| `baseline_safe_scan` | 3 / 50 | 6.0% | 157.62 / 381 | 87.36 |
| `tas_winrate_lowrisk` | 14 / 50 | 28.0% | 227.94 / 381 | 125.20 |
