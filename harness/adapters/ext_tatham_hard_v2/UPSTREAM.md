# ext_tatham_hard_v2

Second hard/large puzzle stress suite with an honest bounded-budget baseline against the full deterministic native C solver from `ghewgill/puzzles`. Covers 6 puzzle types not included in `ext_tatham_hard_budget`.

## Upstream Source

- Repository: https://github.com/ghewgill/puzzles
- Local checkout (read-only): `/tmp/open-tas-ext-batch4/puzzles`
- Commit SHA: `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- License: MIT (Simon Tatham's Portable Puzzle Collection)

## Reused Read-Only Binaries

No source files were copied or recompiled. This adapter invokes existing compiled binaries read-only:

- `harness/adapters/ext_tatham_puzzles/bin/{pattern_gen,patternsolver}`
- `harness/adapters/ext_tatham_b2/bin/{slant_gen,slantsolver,galaxies_gen,galaxiessolver}`
- `harness/adapters/ext_tatham_b3/bin/{keen_gen,keensolver,towers_gen,towerssolver}`
- `harness/adapters/ext_tatham_b4_api/bin/tracks_solve`

## Hard / Large Parameter Configs

| Puzzle | Config | Difficulty / Size | Mode |
| --- | --- | --- | --- |
| `pattern` | `20x20` | 20x20 Nonogram (400 cells) | `gen_plus_solver` |
| `slant` | `12x12dh` | 12x12 Hard (`DIFF_HARD`) | `gen_plus_solver` |
| `galaxies` | `15x15` | 15x15 Spiral Galaxies | `gen_plus_solver` |
| `keen` | `9du` | 9x9 Unreasonable (`DIFF_UNREASONABLE`) | `gen_plus_solver` |
| `towers` | `8du` | 8x8 Unreasonable (`DIFF_UNREASONABLE`) | `gen_plus_solver` |
| `tracks` | `12x12dt` | 12x12 Tricky (`DIFF_TRICKY`) | `api_solve` |

## Bounded-Budget Baseline Policy

- Step budget: `64` moves
- Wall-clock cap: `50.0 ms`
- Honest evaluation: `solved: false` (`final_score: 0.0`) whenever generation exceeds `50.0 ms` or full solution complexity exceeds `64` moves.
- Determinism: double-run SHA-256 verification on `seed=42` for both full solver and lightweight bounded-budget runs, plus distinct SHA-256 verification on `alt_seed=99`.

## Run & Validate

```bash
python3 harness/adapters/ext_tatham_hard_v2/run_and_verify.py
python3 scripts/validate_submission.py
```
