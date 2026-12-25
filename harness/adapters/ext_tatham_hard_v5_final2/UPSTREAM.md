# ext_tatham_hard_v5_final2

Final hard/large puzzle stress suite covering the last 2 native C puzzles in `ghewgill/puzzles`: `unruly` and `dominosa`. Runs both the full deterministic native C solver and an honest strict 64-step / 50.0 ms bounded-budget lightweight baseline.

## Upstream Source

- Repository: https://github.com/ghewgill/puzzles
- Local checkout (read-only): `/tmp/open-tas-ext-batch4/puzzles`
- Commit SHA: `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- License: MIT (Simon Tatham's Portable Puzzle Collection)

## Reused Read-Only Binaries

No source files were copied or recompiled. This adapter invokes existing compiled binaries read-only:

- `harness/adapters/ext_tatham_b2/bin/{unruly_gen,unrulysolver}`
- `harness/adapters/ext_tatham_b4_api/bin/dominosa_solve`

## Hard / Large Parameter Configs

| Puzzle | Config | Difficulty / Size | Mode |
| --- | --- | --- | --- |
| `unruly` | `14x14dn` | 14x14 Unruly Normal (196 cells, max official preset) | `gen_plus_solver` |
| `dominosa` | `12` | Double-12 Dominosa (91 dominoes, 182 cells) | `headless_solve` |

Note: `dominosa`'s largest built-in preset (`9`, double-9) has only 55 dominoes, which falls under the 64-step budget; using `12` (double-12, 91 dominoes) creates a genuine non-saturated hard/large task that exceeds the 64-step cap.

## Bounded-Budget Baseline Policy

- Step budget: `64` moves
- Wall-clock cap: `50.0 ms`
- Honest evaluation: `solved: false` (`final_score: 0.0`) whenever generation/solving exceeds `50.0 ms` or full solution complexity exceeds `64` moves.
- Determinism: double-run SHA-256 verification on `seed=42` for both full solver and lightweight bounded-budget runs, plus distinct SHA-256 verification on `alt_seed=99`.

## Run & Validate

```bash
python3 harness/adapters/ext_tatham_hard_v5_final2/run_and_verify.py
python3 scripts/validate_submission.py
```
