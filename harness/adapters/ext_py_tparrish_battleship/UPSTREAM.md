# Upstream Provenance: `T-parrish/battleship`

- **Repository**: https://github.com/T-parrish/battleship
- **Commit**: `70bab110029633b88a282a21d2aa467b7dbc566e` (`70bab1100296`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Author**: Taylor Parrish (2022)
- **Language / Runtime**: Python 3.10+ (standard library only for core `src.board.Board`, `src.validation.GameStateValidator`, and `ai.targeting.SuggestedBomb`)
- **Integration**: Zero-edit import of upstream `src/board.py`, `src/validation.py`, and `ai/targeting.py`. The adapter constructs an `8x8` `Board` with the classic 5-ship fleet (Carrier=5, BattleShip=4, Cruiser=3, Submarine=3, Destroyer=2; 17 total ship cells) matching upstream `main.py`, and drives shots exclusively through `board.log_hit(SuggestedBomb(x, y))` with fog-of-war observations only.
- **Note**: Upstream `ai/targeting.py::NaiveTargetingAgent` declares `cell_opts`, `hits`, and `cache` as class-level mutable attributes; this adapter avoids state leakage by driving `Board.log_hit(SuggestedBomb(x, y))` directly with clean per-episode agent state.
