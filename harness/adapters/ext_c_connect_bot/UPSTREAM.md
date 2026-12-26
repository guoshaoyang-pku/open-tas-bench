# Upstream Attribution: `GamerZero9512/connect-bot`

- **Repository**: https://github.com/GamerZero9512/connect-bot
- **Commit SHA**: `de149a90a48b4034619915b6cb310a483cdd9c4c`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language**: C (ANSI C)
- **Author**: `GamerZero9512` (2026)

## Adapter Integration Notes

- `upstream/connect-bot.c` is copied unmodified from `GamerZero9512/connect-bot` at commit `de149a90a48b4034619915b6cb310a483cdd9c4c`.
- `driver.c` includes `upstream/connect-bot.c` with lightweight compile-time shims (`#define scanf shim_scanf`, `#define srand shim_srand`, `#define rand shim_rand`, `#define main upstream_main`) so upstream source remains untouched.
- `shim_srand` / `shim_rand` implement a deterministic 32-bit LCG PRNG so `init_zobrist()` produces identical Zobrist keys across hosts and libc implementations.
- `shim_scanf` reads from an internal script buffer instead of blocking on interactive `stdin`.
- To guarantee bit-exact determinism independent of call ordering, `driver.c` clears the global transposition table `tt` before each search invocation (`memset(tt, 0, sizeof(tt))`) and tracks exact node counts via a lightweight `search()` wrapper.
- Baseline policy (`baseline_greedy_d1`) calls unmodified `get_best_move()` at depth 1; stronger TAS policy (`tas_alphabeta_d6`) calls unmodified `get_best_move()` at depth 6; fixed opponent (`fixed_opp_d3`) calls unmodified `get_best_move()` at depth 3.
- Compilation and double-run verification are offloaded to CPU-only worker `pro5kvrdma2` under `/dev/shm/connect_bot_work` (`nice -n 10`, zero GPU).
