# Upstream Attribution: `Stermere/Checkers-Engine`

- **Repository**: https://github.com/Stermere/Checkers-Engine
- **Commit SHA**: `1fa785edbe8003445163a63f00f04a4c0b77254b`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language**: C (with optional Python/WASM bindings, isolated via `#ifdef`)
- **Author**: Collin Kees (`Stermere`, 2023–2026)

## Adapter Integration Notes

- `upstream/src/engine/` is copied unmodified from `Stermere/Checkers-Engine` at commit `1fa785edbe8003445163a63f00f04a4c0b77254b` (excluding `.git`, Python binaries, and GUI assets).
- `driver.c` is a standalone C11 CLI harness that `#include`s `upstream/src/engine/board_search.c` directly with `-DPRINT_OUTPUT=0 -DUSE_ENDGAME_DB=0 -DTT_ENTRIES_LOG2=20` and zero edits to upstream files.
- To guarantee bit-exact determinism independent of host CPU speed, `driver.c` invokes `start_board_search()` with a large time ceiling (`1e6f`) so iterative deepening always terminates cleanly at the exact requested fixed depth rather than on `clock()` elapsed time.
- Game state transitions, legal move generation (forced captures, multi-jumps, king promotions), and board updates use the unmodified upstream functions (`get_piece_locations`, `generate_all_moves`, `generate_moves`, `update_board`, `get_next_board_state`).
- Heavy compilation and double-run verification are offloaded to CPU-only worker `pro5kvrdma2` under `/dev/shm/checkers_engine_work` (`nice -n 10`, zero GPU).
