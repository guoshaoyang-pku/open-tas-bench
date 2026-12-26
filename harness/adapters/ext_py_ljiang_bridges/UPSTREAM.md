# Upstream Metadata: ljiang9/bridges

- **Adapter ID**: `ext_py_ljiang_bridges`
- **Upstream Repository**: `ljiang9/bridges`
- **Upstream URL**: https://github.com/ljiang9/bridges
- **Upstream Commit**: `1514a3520590acd45dd32bc09ccdf0fa14ceab9d`
- **License**: MIT (verbatim copy in `UPSTREAM_LICENSE`)
- **Language**: Python 3 (stdlib only)
- **Genre**: Hashiwokakero / Bridges puzzle generator & exact solver
- **Batch 66 Smoke Status**: `PASS_CORE`

## Vendored Files (`upstream/`)

- `bridges.py` — unmodified upstream puzzle generator, candidate edge extractor, crossing detector, connectivity checker, exact backtracking solver (`solve_puzzle`), and independent verifier (`check_solution`).
- `__main__.py` — unmodified upstream CLI entry point.

## Benchmark Design

8 diverse deterministic puzzles spanning 4x4 to 7x7 grids (4 to 11 islands):
1. `4x4_corners` — handcrafted 4x4 corner puzzle from upstream `selftest()` (4 islands, all degree 2, unique solution)
2. `5x5_s1` — generated 5x5 (`seed=1`, target 6 islands)
3. `5x5_s42` — generated 5x5 (`seed=42`, target 7 islands)
4. `5x5_s101` — generated 5x5 (`seed=101`, target 8 islands)
5. `6x6_s7` — generated 6x6 (`seed=7`, target 8 islands)
6. `6x6_s19` — generated 6x6 (`seed=19`, target 9 islands)
7. `6x6_s33` — generated 6x6 (`seed=33`, target 10 islands)
8. `7x7_s55` — generated 7x7 (`seed=55`, target 11 islands)

Policies compared:
- `baseline` (`baseline_greedy`): Single-pass greedy edge placement in canonical order (places `min(2, rem[i], rem[j])` if no crossing, no backtracking).
- `tas_solver` (`tas_exact_solver`): Exact upstream backtracking solver (`solve_puzzle(..., max_solutions=1)`) verified by upstream `check_solution()`.

## Notes

- Zero shims or modifications to upstream code required.
- All runs double-run verified on `pro5kvrdma2` with `nice -n 10` and zero GPU.
