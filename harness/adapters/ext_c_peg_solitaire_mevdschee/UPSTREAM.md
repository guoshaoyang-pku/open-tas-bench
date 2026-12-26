# Upstream Attribution: `mevdschee/peg-solitaire.c`

- **Repository**: https://github.com/mevdschee/peg-solitaire.c
- **Commit SHA**: `b651d8406faecbb552102e4e20bcf84e52f9d98e`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language**: C (C99 / POSIX termios)
- **Author**: Maurits van der Schee (2026)

## Adapter Integration Notes

- `upstream/peg-solitaire.c` is copied verbatim and unmodified from `mevdschee/peg-solitaire.c` at commit `b651d8406faecbb552102e4e20bcf84e52f9d98e`.
- `driver.c` includes `upstream/peg-solitaire.c` with `#define main upstream_peg_solitaire_main` so upstream `board_s`, `initialize()`, `select()`, `moveUp()`, `moveDown()`, `moveLeft()`, `moveRight()`, `won()`, and `gameEnded()` are compiled and executed unmodified.
- All 5 built-in upstream layouts (`french`, `german`, `asymmetric`, `english`, `diamond`) plus 3 reverse-constructed solvable endgames (`mini_8_easy`, `mini_12_med`, `mini_18_hard` built on the upstream English cross mask with a deterministic `xorshift64*` PRNG) form the 8-puzzle suite.
- Baseline policy (`baseline_greedy_center`): greedy single-step policy choosing the legal jump that minimizes Manhattan distance to `board.win`.
- Stronger TAS policy (`tas_backtrack_zobrist`): bitboard backtracking DFS over the playable mask with an open-addressing failed-state transposition table (`2^21` slots) and inward-heuristic move ordering. Every reported action sequence is replayed through unmodified upstream `select()` + `move*()` and checked with `won()`.
- Compilation and double-run verification are offloaded to CPU-only worker `pro5kvrdma2` under `/dev/shm/peg_sol_mevdschee_work` (`nice -n 10`, zero GPU).
