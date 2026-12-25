# Tatham (`ghewgill/puzzles`) Native C Coverage Audit

- **Generated:** `2026-12-25T09:55:43Z`
- **Total compiled/adapted games:** **28 / 28** (base `status_solved=1`: **28 / 28**)
- **Hard-budget covered:** **12 / 28** (42.86%)
  - `ext_tatham_hard_budget`: **6** (`bridges`, `lightup`, `loopy`, `net`, `solo`, `tents`)
  - `ext_tatham_hard_v2`: **6** (`galaxies`, `keen`, `pattern`, `slant`, `towers`, `tracks`)
  - `ext_tatham_hard_v3`: **0** (directory does not exist yet)
- **Hard-suite full solver solved:** **12 / 12**
- **Hard-suite lightweight budget (64 steps / 50 ms):** **1 solved** (`tents`), **11 unsolved**
- **Remaining uncovered puzzles:** **16 / 28** (57.14%)

## All 28 Puzzles Matrix

| Puzzle | Base Adapter | Mode | Base Params | Base Moves | Hard Suite | Hard Params | Full Solved | LW Budget Solved | LW Reason / Ratio |
|---|---|---|---|---:|---|---|---|---|---|
| `bridges` | `ext_tatham_b4_api` | `api_solve` | `7x7m2` | 67 | `ext_tatham_hard_budget` | `15x15m2d2` | Yes | No | step_budget_exceeded (0.8312) |
| `dominosa` | `ext_tatham_b4_api` | `api_solve` | `6` | 29 | `—` | `—` | — | — | — |
| `fifteen` | `ext_tatham_b5_api` | `api_solve` | `4x4` | 1 | `—` | `—` | — | — | — |
| `filling` | `ext_tatham_b2` | `gen_plus_solver` | `13x9` | 1 | `—` | `—` | — | — | — |
| `galaxies` | `ext_tatham_b2` | `gen_plus_solver` | `7x7` | 39 | `ext_tatham_hard_v2` | `15x15` | Yes | No | step_budget_exceeded (0.3122) |
| `keen` | `ext_tatham_b3` | `gen_plus_solver` | `6` | 1 | `ext_tatham_hard_v2` | `9du` | Yes | No | step_budget_exceeded (0.7901) |
| `lightup` | `ext_tatham_puzzles` | `gen_plus_solver` | `7x7` | 12 | `ext_tatham_hard_budget` | `14x14d2` | Yes | No | wall_clock_and_step_budget_exceeded (0.8421) |
| `loopy` | `ext_tatham_puzzles` | `gen_plus_solver` | `10x10t0` | 1 | `ext_tatham_hard_budget` | `15x15t0dh` | Yes | No | step_budget_exceeded (0.1333) |
| `magnets` | `ext_tatham_b3` | `gen_plus_solver` | `6x5` | 31 | `—` | `—` | — | — | — |
| `map` | `ext_tatham_b2` | `gen_plus_solver` | `20x15n30` | 1 | `—` | `—` | — | — | — |
| `net` | `ext_tatham_b5_api` | `api_solve` | `5x5` | 44 | `ext_tatham_hard_budget` | `11x11w` | Yes | No | step_budget_exceeded (0.3005) |
| `netslide` | `ext_tatham_b5_api` | `api_solve` | `3x3` | 1 | `—` | `—` | — | — | — |
| `pattern` | `ext_tatham_puzzles` | `gen_plus_solver` | `15x15` | 1 | `ext_tatham_hard_v2` | `20x20` | Yes | No | step_budget_exceeded (0.16) |
| `range` | `ext_tatham_b4_api` | `api_solve` | `9x6` | 81 | `—` | `—` | — | — | — |
| `rect` | `ext_tatham_b4_api` | `api_solve` | `7x7` | 1 | `—` | `—` | — | — | — |
| `signpost` | `ext_tatham_b3` | `gen_plus_solver` | `4x4` | 1 | `—` | `—` | — | — | — |
| `singles` | `ext_tatham_b3` | `gen_plus_solver` | `5x5` | 26 | `—` | `—` | — | — | — |
| `sixteen` | `ext_tatham_b5_api` | `api_solve` | `4x4` | 1 | `—` | `—` | — | — | — |
| `slant` | `ext_tatham_b2` | `gen_plus_solver` | `8x8` | 65 | `ext_tatham_hard_v2` | `12x12dh` | Yes | No | step_budget_exceeded (0.4444) |
| `solo` | `ext_tatham_puzzles` | `gen_plus_solver` | `3x3` | 81 | `ext_tatham_hard_budget` | `3x3du` | Yes | No | step_budget_exceeded (0.7901) |
| `tents` | `ext_tatham_b2` | `gen_plus_solver` | `8x8` | 13 | `ext_tatham_hard_budget` | `16x16dt` | Yes | Yes | solved (52/64) |
| `towers` | `ext_tatham_b3` | `gen_plus_solver` | `5` | 1 | `ext_tatham_hard_v2` | `8du` | Yes | No | wall_clock_budget_exceeded (1.0) |
| `tracks` | `ext_tatham_b4_api` | `api_solve` | `8x8` | 308 | `ext_tatham_hard_v2` | `12x12dt` | Yes | No | step_budget_exceeded (0.0957) |
| `twiddle` | `ext_tatham_b5_api` | `api_solve` | `3x3n2` | 1 | `—` | `—` | — | — | — |
| `undead` | `ext_tatham_b4_api` | `api_solve` | `4x4` | 1 | `—` | `—` | — | — | — |
| `unequal` | `ext_tatham_b3` | `gen_plus_solver` | `4` | 1 | `—` | `—` | — | — | — |
| `unruly` | `ext_tatham_b2` | `gen_plus_solver` | `8x8` | 1 | `—` | `—` | — | — | — |
| `untangle` | `ext_tatham_b5_api` | `api_solve` | `10` | 11 | `—` | `—` | — | — | — |

## Remaining 16 Uncovered Puzzles

`ext_tatham_hard_v3` has not been created yet, so all **16** remaining puzzles are currently uncovered.

- **Suggested `ext_tatham_hard_v3` (8 puzzles — 7 `gen_plus_solver` + 1 `api_solve`):** `filling`, `map`, `unruly`, `magnets`, `signpost`, `singles`, `unequal`, `dominosa`
- **Suggested final `ext_tatham_hard_v4` (8 puzzles — all `api_solve`):** `fifteen`, `netslide`, `range`, `rect`, `sixteen`, `twiddle`, `undead`, `untangle`

> **Isolation note:** Read-only audit. Only `harness/adapters/tatham_coverage_audit.json` and `harness/adapters/tatham_coverage_audit.md` were written. No changes were made to `data/`, `site/`, existing adapters, or git history.
