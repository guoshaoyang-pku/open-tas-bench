# ext_py_pac_man_42

Deterministic Python 3.10 headless harness and TAS solver suite for [`Sabofxx/pac-man-42`](https://github.com/Sabofxx/pac-man-42) (Batch 42 #6, MIT license, commit `1649611c6080fc505a5e70ad24ff598254e503bb`).

## Game Rules & Determinism
- Unmodified upstream `pacman.game.Game(cfg)` driven headlessly with its built-in deterministic fallback maze (no `mazegenerator` package, 0 clock/DOM calls).
- Physics runs at native `60 Hz` (`dt = 1/60`), stepped `12` substeps per discrete action (`tick_rate_hz = 5.0`, matching `player_speed = 5.0` cells/sec).
- Primary level `fallback_7x7` (`width=7, height=7`, `15x15` grid): `128` regular pacgums (`10` pts) + `4` super-pacgums (`50` pts) = `132` total pacgums (`1480` base pellet score), `4` corner ghosts (`chase`, `ambush`, `random`, `scatter`), `3` lives, `90s` level timer (`450` max action steps).
- Note on upstream seed behavior: `config["seed"]` seeds `Game._rng` for level progression, whereas level 1's fallback maze and each ghost's `random.Random(ghost_id * 997 + x * 31 + y * 17)` are fixed by upstream formula across `s42` and `s99`.
- `determinism_hash` is the SHA-256 of the canonical JSON per-action trace (`step, tick, pac, ghosts, ghost_states, score, lives, deaths, remaining_pacgums, time_left_ms, mode, cleared, done`).
- `actions_sha256` is the SHA-256 of the canonical JSON `actions` array.

## Solvers
- `baseline_greedy_bfs`: Greedy BFS to the nearest remaining pacgum avoiding tiles currently occupied by normal ghosts.
- `tas_beam_route`: Deterministic beam-search portfolio (`beam_w24_fast`, `beam_w32_super`, `beam_w48_tight`) over exact cloned `Game` states (including ghost RNG state), ranking `(cleared, deaths == 0, -deaths, -frames_or_moves, score)`.

## Usage (on `pro5kvrdma2`)
```bash
nice -n 10 python3 cli.py --mode all --upstream-dir /dev/shm/pac_man_42_work/pac-man-42 --levels fallback_7x7 --seeds 42 99 --out-dir /dev/shm/pac_man_42_work/runs
nice -n 10 python3 cli.py --mode verify --upstream-dir /dev/shm/pac_man_42_work/pac-man-42 --verify-files /dev/shm/pac_man_42_work/runs/ext_py_pac_man_42_*.json
```
