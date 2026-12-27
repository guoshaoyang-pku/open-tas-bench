# `ext_iwanna_deep` Cold-Start 794-Frame Solver

Minimal, portable cold-start solver for `ext_iwanna_deep` (`level-1-full-gauntlet`, seed 42, 50 Hz).

- Searches from `initialState()` using only the pinned Deep `stepState` mirror and the level-1 map parsed from the pinned upstream `aiwana.html`.
- Contains **no** hardcoded action sequences, **no** embedded third-party game files or assets, and **no** hardcoded user paths.
- Strictly validates SHA-256 digests of the local upstream HTML, `aiwana_adapter.mjs`, and `run_and_verify.mjs` before executing.
- Produces a zero-death clear at **794 frames (15.88 s)** across all 8 sectors (score `10000`, upstream `clear` alert) in **32,468 / 50,000** metered `stepState` calls (including **734** dead/null expansions and the full 794-frame final replay).

## Pinned Inputs (SHA-256)

| Input | CLI flag | Env var | Pinned SHA-256 |
|---|---|---|---|
| Upstream `aiwana.html` (`omicronrex/aiwana.html`, commit `50de84f318a2b137cb4b4c75445b36d9fa49cb68`) | `--upstream <path>` | `AIWANA_UPSTREAM_PATH` | `ab9315958e7963cc468b41358bbb4dd08569366376a2f22dafba8d1a5e86a53b` |
| Adapter `aiwana_adapter.mjs` | `--adapter <path>` | `AIWANA_ADAPTER_PATH` (default: `../../ext_iwanna/aiwana_adapter.mjs`) | `b9c54ffbb4610e30611bb721962c98fe1d3002792723ba85797054fe68fa0036` |
| Deep driver `run_and_verify.mjs` | `--driver <path>` | `DEEP_DRIVER_PATH` (default: `../run_and_verify.mjs`) | `1aeecdfd21e53e9242abb2a8e9645784d651ddee68d6668d084d7f6f1df0ef15` |

## Usage

Default mode writes JSON to `stdout` only and creates no files:

```sh
UV_THREADPOOL_SIZE=1 nice -n 17 node --single-threaded \
  harness/adapters/ext_iwanna_deep/solver/cli.mjs \
  --upstream /path/to/aiwana.html
```

Or using environment variables:

```sh
AIWANA_UPSTREAM_PATH=/path/to/aiwana.html \
UV_THREADPOOL_SIZE=1 nice -n 17 node --single-threaded \
  harness/adapters/ext_iwanna_deep/solver/cli.mjs
```

Write artifacts (`replay.json`, `search.json`, `frames.json`, `receipt.json`) into a **new** directory:

```sh
UV_THREADPOOL_SIZE=1 nice -n 17 node --single-threaded \
  harness/adapters/ext_iwanna_deep/solver/cli.mjs \
  --upstream /path/to/aiwana.html \
  --out /path/to/new_output_dir
```

Run the verification & error-handling test suite:

```sh
AIWANA_UPSTREAM_PATH=/path/to/aiwana.html \
UV_THREADPOOL_SIZE=1 nice -n 17 node --single-threaded --test tests/deep-solver.mjs
```

## Budget Accounting & Honest Development Disclosure

- **Single cold-start run**: **32,468 / 50,000** real Deep `stepState` calls (including **734** dead/null branches, failed trials, retraces, and the final 794-frame verification replay inside the search meter). Every call is guarded by a single `meteredWorld` wrapper that throws before the 50,001st call.
- **Independent post-search verification**: after `solveCold()` returns, the CLI independently replays the 794 actions through two fresh unmodified `AiwanaAdapter` VM instances (`step` + `executeAndCollectStats`) and checks per-tick mirror agreement (`x, y, vsp, jump, djump, uplk, onplatform, dead, finished`). This post-search verification never feeds back into the search and is counted separately.
- **Development tuning disclosure**: the search structure, stage ordering, and heuristic weights were tuned offline on this same level-1 map across three prior development phases before freezing the algorithm:
  - Phase A (`iwanna`, first cold clear 876 -> 852 frames): 73 development runs (~2.35M logged steps in 69 runs + up to 200k in 4 local optimization runs).
  - Phase B (`deeper`, 852 -> 812 frames): ~21,158,795 estimated development steps (20,114,577 logged across 6 batch logs + ~1,044,218 reconstructed manual trials).
  - Phase C (`under800`, 812 -> 794 frames): 104,580,950 steps across 47 development calls (including 23 calls exceeding 50,000 and one 10,000,000-step budget-exhausted diagnostic run), plus 361,050 steps across 9 recorded independent reruns/freezes.
- **No optimality proof**: 794 frames (15.88 s) is an empirical result, not a proof of global time optimality.
