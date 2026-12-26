# Upstream: cash/minesweeper

- **Repository**: https://github.com/cash/minesweeper
- **Commit SHA**: `804d49abecf5f9797b65344578fa9087fcaecc76`
- **Language**: Python (stdlib only in `minesweeper/minesweeper.py`)
- **License**: MIT (`LICENSE.md`, copied verbatim to `UPSTREAM_LICENSE`)
- **Batch 63 Status**: `PASS_WITH_SHIM`

## Headless Shim Notes

The upstream package `__init__.py` imports `visualize.py` (which depends on `pygame`),
so this adapter vendors `minesweeper/minesweeper.py` directly into `upstream/minesweeper.py`
and imports `GameConfig`, `Game`, and `GameStatus` directly without loading `pygame`.

Upstream `Game._place_mines()` uses Python's module-level `random.randint(...)`.
The adapter sets `random.seed(rng_seed)` immediately prior to instantiating `Game(config)`
to guarantee 100% deterministic mine placement and reproducible replay verification.
