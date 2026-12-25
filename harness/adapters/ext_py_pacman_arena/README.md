# ext_py_pacman_arena

Deterministic Python 3.10 harness and TAS solver suite for [`hakan-gecili/pacman-arena`](https://github.com/hakan-gecili/pacman-arena) (Batch 38, MIT license, commit `93ab708d`).

## Game Rules & Determinism
- Turn-based 19x15 Pac-Man arena (`arena_19x15`): 142 open cells, 141 pellets (max score `1410`), 3 lives, 2 ghosts moving every 2 Pac-Man steps (`GHOST_CHASE_PROB = 0.6`).
- All ghost RNG comes from per-game `random.Random(seed)`. No game rules are altered; `pacman_arena.game.Game` is driven directly.
- `determinism_hash` is the SHA-256 of the canonical JSON per-step state trace (`step, tick, pac, ghosts, score, lives, lives_lost, pellets_eaten, cleared, done`).
- `actions_sha256` is the SHA-256 of the canonical JSON `actions` array (`["up"|"down"|"left"|"right", ...]`).
- Every generated replay is double-run verified (`verified_double_run: true`).

## Solvers
- `baseline_greedy_d4`: Upstream greedy heuristic (`pacman_arena.paths.candidate_options(game, depth=4)`).
- `tas_bfs_evade`: Pure BFS nearest-safe-pellet routing with ghost reachability blocking (no RNG peeking).
- `tas_beam_pellet_route`: Deterministic portfolio selecting the best `(cleared, score, -deaths, -steps)` across `tas_bfs_evade` and multi-weight beam-search pellet routers over exact cloned `Game` states (`rng.getstate()`/`setstate()`).

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 python3 cli.py --mode all --seeds 42 99 --out-dir /tmp/open-tas-ext-batch38/runs
nice -n 10 python3 cli.py --mode verify --verify-files /tmp/open-tas-ext-batch38/runs/ext_py_pacman_arena_*.json
```
