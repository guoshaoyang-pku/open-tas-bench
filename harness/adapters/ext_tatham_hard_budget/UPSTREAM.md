# ext_tatham_hard_budget

Hard/large puzzle tier adapter with an honest bounded-budget baseline against the full deterministic native C solver from `ghewgill/puzzles`.

## Upstream Source

- Repository: https://github.com/ghewgill/puzzles
- Local checkout (read-only): `/tmp/open-tas-ext-batch4/puzzles`
- Commit SHA: `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- License: MIT (Simon Tatham's Portable Puzzle Collection)

## Reused Read-Only Binaries

No source files were copied or recompiled. This adapter invokes existing compiled binaries read-only:

- `harness/adapters/ext_tatham_puzzles/bin/{solo_gen,solosolver,lightup_gen,lightupsolver,loopy_gen,loopysolver}`
- `harness/adapters/ext_tatham_b2/bin/{tents_gen,tentssolver}`
- `harness/adapters/ext_tatham_b4_api/bin/bridges_solve`
- `harness/adapters/ext_tatham_b5_api/bin/net_solve`

## Hard / Large Parameter Configs

| Puzzle | Config | Difficulty / Size | Mode |
| --- | --- | --- | --- |
| `solo` | `3x3du` | 3x3 Unreasonable (`DIFF_RECURSIVE`) | `gen_plus_solver` |
| `lightup` | `14x14d2` | 14x14 Hard (`difficulty=2`) | `gen_plus_solver` |
| `loopy` | `15x15t0dh` | 15x15 Square Hard (`DIFF_HARD`) | `gen_plus_solver` |
| `bridges` | `15x15m2d2` | 15x15 Max-2 Hard (`difficulty=2`) | `api_solve` |
| `tents` | `16x16dt` | 16x16 Tricky (`DIFF_TRICKY`) | `gen_plus_solver` |
| `net` | `11x11w` | 11x11 Wrapping (`wrapping=TRUE`) | `api_solve` |

## Bounded-Budget Baseline Policy

- Step budget: `64` moves
- Wall-clock cap: `50.0 ms`
- Honest evaluation: `solved: false` (`final_score: 0.0`) whenever generation exceeds `50.0 ms` or full solution complexity exceeds `64` moves.
- Determinism: double-run SHA-256 verification on `seed=42` for both full solver and lightweight bounded-budget runs, plus distinct SHA-256 verification on `alt_seed=99`.

## Run & Validate

```bash
python3 harness/adapters/ext_tatham_hard_budget/run_and_verify.py
python3 scripts/validate_submission.py
```
