# Upstream: `ghewgill/puzzles` (Simon Tatham's Portable Puzzle Collection)

- **Repository:** https://github.com/ghewgill/puzzles
- **Pinned Commit SHA:** `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- **License:** MIT License (verified in upstream `LICENCE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/puzzles`
- **Prior Smoke Verification:** `pass_native_build_and_deterministic` (`harness/adapters/external_smoke_batch4.md`)

## Compiled Native C Puzzles (Zero GUI Dependencies)

Each puzzle is built twice with `clang -O2` + `nullfe.c` + built-in `random.c` + `-lm`:
1. **`<puzzle>solver`**: upstream `-DSTANDALONE_SOLVER` CLI binary.
2. **`<puzzle>_gen`**: linked with `headless_gen.c` calling `thegame.new_desc()`, `validate_desc()`, `new_game()`, `solve()`, `execute_move()`, and `status()`.

| Puzzle | Extra C Sources (from upstream `*.R`) | Default Params Used |
|---|---|---|
| `lightup` | `combi.c` | `7x7` (default) |
| `solo` | `divvy.c dsf.c` | `3x3` (default) |
| `loopy` | `tree234.c dsf.c grid.c penrose.c loopgen.c` | `10x10t0` (default) |
| `pattern` | *(none)* | `15x15` (default) |

## Determinism Contract

- All puzzle generation uses upstream `random_new(seed, strlen(seed))` (SHA-based PRNG in `random.c`) with fixed seed `"42"`.
- No wall-clock time, OS randomness, or GUI front-end code is linked.
- `run_and_verify.py` performs double-run SHA-256 verification on both `<puzzle>_gen` and `<puzzle>solver` outputs, checks that seed `"99"` yields a distinct hash, and writes canonical replay JSONs matching `harness/schema/replay.schema.json` to `submissions/runs/ext_tatham_<puzzle>.json`.
