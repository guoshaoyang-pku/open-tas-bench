# Upstream Source: Sherif-Abdou/Checkers

- **Repository**: https://github.com/Sherif-Abdou/Checkers
- **Commit SHA**: `629d47b691b8a90ecd10686819aca00f7ed42b7e`
- **License**: MIT (`UPSTREAM_LICENSE`, Copyright (c) 2017 Sherif)
- **Language**: Python (uses `numpy` for `(8, 8)` board and `(8, 8, 64)` Zobrist table; adapter provides a zero-dependency pure-Python `numpy` shim when `numpy` is absent)
- **Files vendored**: `model.py`, `ai.py`, `README.md` (unmodified; `view.py` graphics omitted)

## Adapter Notes

- Upstream `model.copyBoard(origin)` iterates over global `model.board` rather than `origin`. At runtime, `adapter.py` patches `model.copyBoard` in memory with a pure-copy implementation so upstream `ai.findJumps` multi-jump recursion evaluates the passed board accurately without modifying upstream source files.
- Upstream `model.py` populates `zobrist_table` via `random.randint(0, 1000000)` at import time; `adapter.py` seeds `random.seed(0)` prior to import for determinism.
- Board generation uses upstream `model.Piece`, `model.Checker`, `model.King`, `model.hasWon`, and move generation/execution uses upstream `ai.findMoves`, `ai.findJumps`, and `ai.Move.apply`.
