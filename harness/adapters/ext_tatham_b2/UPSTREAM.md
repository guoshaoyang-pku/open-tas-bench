# Upstream: `ghewgill/puzzles` — Batch 2 (6 Additional Native C Puzzles)

- **Repository:** https://github.com/ghewgill/puzzles
- **Pinned Commit SHA:** `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- **License:** MIT License (verified in upstream `LICENCE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/puzzles`
- **Read-Only Template:** `harness/adapters/ext_tatham_puzzles/` (excludes `lightup`, `solo`, `loopy`, `pattern`)

## Compiled Native C Puzzles (Zero GUI Dependencies)

Each puzzle is built twice with `clang -O2` + `nullfe.c` + built-in `random.c` + `-lm`:
1. **`<puzzle>solver`**: upstream `-DSTANDALONE_SOLVER` CLI binary.
2. **`<puzzle>_gen`**: linked with `headless_gen.c` calling `thegame.new_desc()`, `validate_desc()`, `new_game()`, `solve()`, `execute_move()`, and `status()`.

| Puzzle | Extra C Sources (from upstream `*.R`) | Description |
|---|---|---|
| `filling` | `dsf.c` | Polyomino area puzzle |
| `galaxies` | `dsf.c` | Rotationally symmetric polyomino puzzle |
| `map` | `dsf.c` | 4-colour map-colouring puzzle |
| `slant` | `dsf.c` | Slanting-line maze-drawing puzzle |
| `tents` | `maxflow.c dsf.c` | Tent-placing bipartite matching puzzle |
| `unruly` | *(none)* | Black and white grid no-three-in-a-row puzzle |

## Determinism Contract

- All puzzle generation uses upstream `random_new(seed, strlen(seed))` (SHA-based PRNG in `random.c`) with fixed seed `"42"`.
- No wall-clock time, OS randomness, or GUI front-end code is linked.
- `run_and_verify.py` performs double-run SHA-256 verification on both `<puzzle>_gen` and `<puzzle>solver` outputs, checks that seed `"99"` yields a distinct hash, and writes canonical replay JSONs matching `harness/schema/replay.schema.json` to `submissions/runs/ext_tatham_b2_<puzzle>.json`.
