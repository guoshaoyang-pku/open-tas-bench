# Upstream Attribution: `pavlosdais/Quoridor`

- **Repository**: https://github.com/pavlosdais/Quoridor
- **Commit SHA**: `1882a2eb7653d9f275a04f94934e66b3359e9077`
- **License**: MIT (`upstream/LICENSE`)
- **Language**: C (pure standard library, compiled via `make` into `bin/ipquoridor`)
- **Authors**: Pavlos Dais & Stavros Prentzas (University of Athens, 2021)

## Adapter Integration Notes

- `upstream/` is unmodified and built via `make` into `bin/ipquoridor`.
- `adapter.py` drives the unmodified `bin/ipquoridor` binary strictly through its stdin/stdout QTP protocol (`boardsize`, `walls`, `playmove`, `playwall`, `winner`, `showboard`, `quit`).
- Because `ipquoridor`'s built-in `genmove` uses `clock()`-based wall-clock timeouts (4–14s per move), this adapter does **not** invoke `genmove`; all benchmark agents and the fixed opponent use deterministic fixed-depth/budget search and are validated move-by-move by the unmodified `bin/ipquoridor` state machine.
- Coordinate convention verified against `showboard`:
  - Columns `a`–`i` (left to right), rows `1`–`9` (bottom to top).
  - Black starts at `e9` (moves first, goal row `1`); White starts at `e1` (goal row `9`).
  - Horizontal wall `e3 h` blocks between rows `3`–`2` across columns `E`–`F`.
  - Vertical wall `d6 v` blocks between columns `D`–`E` across rows `6`–`5`.
