# Upstream: `ghewgill/puzzles` — Batch 5 API (6 Headless-API Native C Puzzles)

- **Repository:** https://github.com/ghewgill/puzzles
- **Pinned Commit SHA:** `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- **License:** MIT License (verified in upstream `LICENCE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/puzzles`
- **Read-Only Driver Reused:** `harness/adapters/ext_tatham_b4_api/headless_solve.c`

## Compiled Native C Puzzles (Zero GUI Dependencies)

Each puzzle is compiled with `clang -O2` linking `../ext_tatham_b4_api/headless_solve.c` (read-only) + `nullfe.c` + built-in `random.c` + `misc.c` + `malloc.c` + `-lm` into `bin/<puzzle>_solve`.

The driver calls `thegame.new_desc()`, `thegame.validate_desc()`, `thegame.new_game()`, `thegame.solve()`, `thegame.execute_move()`, and asserts `thegame.status(solved) == +1` (`status_solved`).

| Puzzle | Extra C Sources (from upstream `*.R`) | Description |
|---|---|---|
| `fifteen` | *(none)* | Sliding block puzzle (15-puzzle) |
| `netslide` | `tree234.c` | Toroidal sliding network puzzle |
| `untangle` | `tree234.c` | Planar graph layout puzzle |
| `twiddle` | *(none)* | Rotational sliding block puzzle |
| `sixteen` | *(none)* | Toroidal sliding block puzzle |
| `net` | `tree234.c`, `dsf.c`, `net_stub.c` | Network jigsaw puzzle (`net_stub.c` provides an unreachable `get_random_seed()` link stub referenced only by `new_ui()`) |

## Excluded Candidates (Probed, Did Not Pass `status_solved == 1`)

- `flip`, `flood`, `inertia`, `blackbox`, `guess`: `status_solved != 1` after single `execute_move(solve_move)`.
- `samegame`, `pegs`, `cube`: `thegame.solve()` returned `NULL` / unsupported.

## Determinism Contract

- All puzzle generation uses upstream `random_new(seed, strlen(seed))` (SHA-based PRNG in `random.c`) with fixed seed `"42"`.
- No wall-clock time, OS randomness, or GUI front-end code is linked.
- `run_and_verify.py` performs double-run SHA-256 verification on `<puzzle>_solve 42`, asserts `status_solved == 1`, checks that seed `"99"` yields a distinct SHA-256 hash, writes canonical replay JSONs matching `harness/schema/replay.schema.json` to `submissions/runs/ext_tatham_b5_api_<puzzle>.json`, and writes `verify_summary.json`.
