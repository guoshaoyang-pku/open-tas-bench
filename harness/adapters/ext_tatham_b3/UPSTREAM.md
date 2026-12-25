# Upstream: `ghewgill/puzzles` — Batch 3 (6 Additional Native C Puzzles)

- **Repository:** https://github.com/ghewgill/puzzles
- **Pinned Commit SHA:** `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- **License:** MIT License (verified in upstream `LICENCE`)
- **Local Checkout Reused:** `/tmp/open-tas-ext-batch4/puzzles`
- **Read-Only Templates:** `harness/adapters/ext_tatham_puzzles/` (`lightup`, `solo`, `loopy`, `pattern`) and `harness/adapters/ext_tatham_b2/` (`filling`, `galaxies`, `map`, `slant`, `tents`, `unruly`)

## Compiled Native C Puzzles (Zero GUI Dependencies)

Each puzzle is built twice with `clang -O2` + `nullfe.c` + built-in `random.c` + `-lm`:
1. **`<puzzle>solver`**: upstream `-DSTANDALONE_SOLVER` CLI binary.
2. **`<puzzle>_gen`**: linked with `headless_gen.c` calling `thegame.new_desc()`, `validate_desc()`, `new_game()`, `solve()`, `execute_move()`, and `status()`.

| Puzzle | Extra C Sources (from upstream `*.R`) | Description |
|---|---|---|
| `keen` | `latin.c tree234.c maxflow.c dsf.c` | Arithmetic Latin square puzzle (KenKen) |
| `magnets` | `laydomino.c` | Magnet-placing puzzle |
| `signpost` | `dsf.c` | Square-connecting arrow path puzzle |
| `singles` | `dsf.c latin.c maxflow.c tree234.c` | Number-removing puzzle (Hitori) |
| `towers` | `latin.c tree234.c maxflow.c` | Tower-placing Latin square puzzle (Skyscrapers) |
| `unequal` | `latin.c tree234.c maxflow.c` | Latin square puzzle with `>` signs (Futoshiki) |

Note on puzzle selection: `bridges`, `dominosa`, `mines`, and `net` do not define an upstream `STANDALONE_SOLVER` CLI target in `ghewgill/puzzles`, and `pearl`'s `STANDALONE_SOLVER` target (`pearlbench`) is a random-params benchmark rather than a `<game_id>` solver CLI. Selecting `keen`, `magnets`, `signpost`, `singles`, `towers`, and `unequal` provides 6 disjoint puzzles with uniform upstream `<puzzle>solver <game_id>` binaries.

## Determinism Contract

- All puzzle generation uses upstream `random_new(seed, strlen(seed))` (SHA-based PRNG in `random.c`) with fixed seed `"42"`.
- No wall-clock time, OS randomness, or GUI front-end code is linked.
- `run_and_verify.py` performs double-run SHA-256 verification on both `<puzzle>_gen` and `<puzzle>solver` outputs, checks that seed `"99"` yields a distinct hash, and writes canonical replay JSONs matching `harness/schema/replay.schema.json` to `submissions/runs/ext_tatham_b3_<puzzle>.json`.
