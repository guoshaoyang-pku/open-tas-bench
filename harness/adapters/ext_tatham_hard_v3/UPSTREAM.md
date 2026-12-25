# ext_tatham_hard_v3

Third hard/large puzzle stress suite with an honest bounded-budget baseline against the full deterministic native C solver from `ghewgill/puzzles`. Covers 6 puzzle types not included in `ext_tatham_hard_budget` or `ext_tatham_hard_v2`.

## Upstream Source

- Repository: https://github.com/ghewgill/puzzles
- Local checkout (read-only): `/tmp/open-tas-ext-batch4/puzzles`
- Commit SHA: `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- License: MIT (Simon Tatham's Portable Puzzle Collection)

## Reused Read-Only Binaries

No source files were copied or recompiled. This adapter invokes existing compiled binaries read-only:

- `harness/adapters/ext_tatham_b2/bin/{filling_gen,fillingsolver,map_gen,mapsolver}`
- `harness/adapters/ext_tatham_b3/bin/{magnets_gen,magnetssolver,signpost_gen,signpostsolver,singles_gen,singlessolver,unequal_gen,unequalsolver}`

## Hard / Large Parameter Configs

| Puzzle | Config | Difficulty / Size | Mode |
| --- | --- | --- | --- |
| `filling` | `17x13` | 17x13 Fillomino (221 cells) | `gen_plus_solver` |
| `map` | `30x20n80dh` | 30x20 Map 4-Coloring, 80 regions, Hard (`DIFF_HARD`) | `gen_plus_solver` |
| `magnets` | `10x9dt` | 10x9 Magnets, Tricky (`DIFF_TRICKY`) | `gen_plus_solver` |
| `signpost` | `9x9` | 9x9 Signpost (81 cells) | `gen_plus_solver` |
| `singles` | `12x12dk` | 12x12 Singles (Hitori), Tricky (`DIFF_TRICKY`) | `gen_plus_solver` |
| `unequal` | `9dr` | 9x9 Unequal (Futoshiki), Recursive (`DIFF_RECURSIVE`) | `gen_plus_solver` |

## Bounded-Budget Baseline Policy

- Step budget: `64` moves
- Wall-clock cap: `50.0 ms`
- Honest evaluation: `solved: false` (`final_score: 0.0`) whenever generation exceeds `50.0 ms` or full solution complexity exceeds `64` moves.
- Determinism: double-run SHA-256 verification on `seed=42` for both full solver and lightweight bounded-budget runs, plus distinct SHA-256 verification on `alt_seed=99`.

## Run & Validate

```bash
python3 harness/adapters/ext_tatham_hard_v3/run_and_verify.py
python3 scripts/validate_submission.py
```
