# `ext_cpp_latent_sokoban`

Adapter for [`Lulzx/latent-sokoban`](https://github.com/Lulzx/latent-sokoban) (Batch 44 #5, MIT license, commit `5348513fd7f9d19c1188c71a5fb460c5df5c0fe3`).

## License & Provenance
- **Code & procedural benchmark**: MIT License (`Copyright (c) 2026 Latent Sokoban Challenge contributors`).
- **Native C solver core**: `csrc/label_impl.c` compiles cleanly with `gcc -O3 -shared -fPIC csrc/label_impl.c -o liblabel_impl.so`, exposing `fill_dist`, `lookup_dist`, and `free_dist` for exact dense reverse-BFS distance-to-goal lookup on 8×8 boards with up to 4 crates.
- **Classic maps**: Upstream `server/play-levels-original.txt` (Thinking Rabbit Original collection) is intentionally **not** bundled; all 8 curated levels below are deterministic MIT-licensed 8×8 procedural boards matching `latent_sokoban/levels.py` tiers.

## Curated Levels (8 boards, 8×8, 1–4 crates, 8/8 exact optimality proofs)
| `level_id` | Seed | Density | Crates | Baseline (moves/pushes) | Exact A* TAS (moves/pushes) | Delta | `csrc/label_impl.c` Proof |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `proc_8x8_1crate_s101` | 101 | 0.10 | 1 | 8 / 4 | 8 / 4 | 0 | Exact (`dist=8`) |
| `proc_8x8_1crate_s113` | 113 | 0.20 | 1 | 16 / 4 | 16 / 4 | 0 | Exact (`dist=16`) |
| `proc_8x8_2crate_s202` | 202 | 0.12 | 2 | 16 / 7 | 14 / 7 | -2 | Exact (`dist=14`) |
| `proc_8x8_2crate_s209` | 209 | 0.16 | 2 | 28 / 9 | 24 / 9 | -4 | Exact (`dist=24`) |
| `proc_8x8_3crate_s303` | 303 | 0.14 | 3 | 25 / 8 | 18 / 8 | -7 | Exact (`dist=18`) |
| `proc_8x8_3crate_s317` | 317 | 0.18 | 3 | 33 / 10 | 30 / 12 | -3 | Exact (`dist=30`) |
| `proc_8x8_4crate_s404` | 404 | 0.18 | 4 | 36 / 10 | 24 / 8 | -12 | Exact (`dist=24`) |
| `proc_8x8_4crate_s421` | 421 | 0.22 | 4 | 33 / 11 | 31 / 11 | -2 | Exact (`dist=31`) |

## Files
- `harness.cpp` — Independent deterministic Sokoban replay simulator (`--replay`) and admissible bitmask-DP bipartite-matching A*/weighted A* solver (`--solve-opt`). Compiles with `g++ -O3 -std=c++20 -march=native -Wall -Wextra`.
- `run_and_verify.py` — Loads upstream `liblabel_impl.so` via `ctypes`, generates the 8 deterministic 8×8 boards, runs greedy weighted A* (`w=5.0`) baseline vs exact A* (`w=1.0`), verifies exact move optimality against `csrc/label_impl.c`, cross-checks every replay twice in Python and once in C++, and writes `submissions/runs/ext_cpp_latent_sokoban_<level>_<variant>.json`.

## Action Encoding & Metric
- Canonical Sokoban step actions: `u`/`d`/`l`/`r` (walk), `U`/`D`/`L`/`R` (push).
- Primary metric: `moves_to_solve` (`higher_is_better: false`).
- `determinism_hash`: SHA-256 over the full step-by-step trace (board size, map SHA-256, initial state, per-step player coordinates and push flag, final solved/moves/pushes/boxes_on_goal).
- `actions_sha256`: SHA-256 over canonical JSON-serialized `actions` list.
