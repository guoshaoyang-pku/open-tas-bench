# ext_tatham_hard_v4

Fourth and final hard/large puzzle stress suite with an honest bounded-budget baseline against the full deterministic native C solver from `ghewgill/puzzles`. Covers the final 8 puzzle types not included in `ext_tatham_hard_budget`, `ext_tatham_hard_v2`, or `ext_tatham_hard_v3` (completing 28/28 native C puzzle coverage).

## Upstream Source

- Repository: https://github.com/ghewgill/puzzles
- Local checkout (read-only): `/tmp/open-tas-ext-batch4/puzzles`
- Commit SHA: `01c3e382d9c7013f0bb4eb9f1ff2d19bb05d4241`
- License: MIT (Simon Tatham's Portable Puzzle Collection)

## Reused Read-Only Binaries

No source files were copied or recompiled. This adapter invokes existing compiled headless-API native C binaries read-only:

- `harness/adapters/ext_tatham_b4_api/bin/{range_solve,rect_solve,undead_solve}`
- `harness/adapters/ext_tatham_b5_api/bin/{fifteen_solve,netslide_solve,sixteen_solve,twiddle_solve,untangle_solve}`

## Hard / Large Parameter Configs

| Puzzle | Config | Difficulty / Size | Mode |
| --- | --- | --- | --- |
| `fifteen` | `6x6` | 6x6 Sliding 35-Puzzle (36 tiles, permutation) | `api_solve` |
| `netslide` | `11x11w` | 11x11 Wrapping Toroidal Net (121 tiles) | `api_solve` |
| `range` | `15x10` | 15x10 Kuromasu / Range (150 cells) | `api_solve` |
| `rect` | `15x15` | 15x15 Shikaku / Rectangles (420 edges) | `api_solve` |
| `sixteen` | `6x6` | 6x6 Toroidal Sliding Blocks (36 tiles, permutation) | `api_solve` |
| `twiddle` | `5x5n3` | 5x5 Rotating 3x3 Blocks (25 tiles, permutation) | `api_solve` |
| `undead` | `7x7dt` | 7x7 Tricky (max grid size supported by `undead.c`, `DIFF_TRICKY`) | `api_solve` |
| `untangle` | `80` | 80-Vertex Planar Graph | `api_solve` |

## Bounded-Budget Baseline Policy

- Step budget: `64` moves
- Wall-clock cap: `50.0 ms`
- For `netslide`, `range`, `rect`, `undead`, and `untangle`, the native C `SOLVE_MOVE` string contains the full per-cell/edge/vertex solution tokens; the bounded-budget baseline executes up to 64 tokens and checks against the 50 ms cap.
- For the permutation puzzles `fifteen`, `sixteen`, and `twiddle`, upstream `thegame.solve()` returns a single `"S"` macro (instant solved-state reference rather than move steps). The bounded-budget baseline runs a genuine deterministic greedy heuristic solver on the exact scrambled `DESC` board strictly capped at 64 elementary moves (tile slide / toroidal row-col shift / 3x3 block rotation) and 50 ms wall-clock, honestly recording `solved: false` whenever the solved state is not reached.
- Determinism: double-run SHA-256 verification on `seed=42` for both full solver and lightweight bounded-budget runs, plus distinct SHA-256 verification on `alt_seed=99`.

## Run & Validate

```bash
python3 harness/adapters/ext_tatham_hard_v4/run_and_verify.py
python3 scripts/validate_submission.py
```
