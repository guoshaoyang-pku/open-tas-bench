# Upstream: `ghewgill/puzzles` — Batch 4 API (6 Headless-API Native C Puzzles)

- **Repository:** https://github.com/ghewgill/puzzles
- **Pinned Commit SHA:** `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- **License:** MIT License (verified in upstream `LICENCE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/puzzles`
- **Read-Only Reference:** `harness/adapters/ext_tatham_b3/`

## Compiled Native C Puzzles (Zero GUI Dependencies)

These 6 solvable puzzles do not define an upstream `STANDALONE_SOLVER` CLI target in `ghewgill/puzzles`. Each puzzle is compiled with `clang -O2` linking `headless_solve.c` + `nullfe.c` + built-in `random.c` + `misc.c` + `malloc.c` + `-lm` into `bin/<puzzle>_solve`.

The driver calls `thegame.new_desc()`, `thegame.validate_desc()`, `thegame.new_game()`, `thegame.solve()`, `thegame.execute_move()`, and asserts `thegame.status(solved) == +1` (`status_solved`).

| Puzzle | Extra C Sources (from upstream `*.R`) | Description |
|---|---|---|
| `bridges` | `dsf.c` | Bridge-placing puzzle (Hashi) |
| `dominosa` | `laydomino.c` | Domino tiling puzzle |
| `range` | `dsf.c` | Visible-distance puzzle (Kuromasu) |
| `rect` | *(none)* | Rectangles area-division puzzle (Shikaku) |
| `tracks` | `dsf.c` | Path-finding railway track puzzle |
| `undead` | *(none)* | Monster-placing mirror puzzle |

## Determinism Contract

- All puzzle generation uses upstream `random_new(seed, strlen(seed))` (SHA-based PRNG in `random.c`) with fixed seed `"42"`.
- No wall-clock time, OS randomness, or GUI front-end code is linked.
- `run_and_verify.py` performs double-run SHA-256 verification on `<puzzle>_solve 42`, asserts `status_solved == 1`, checks that seed `"99"` yields a distinct SHA-256 hash, writes canonical replay JSONs matching `harness/schema/replay.schema.json` to `submissions/runs/ext_tatham_b4_api_<puzzle>.json`, and writes `verify_summary.json`.
