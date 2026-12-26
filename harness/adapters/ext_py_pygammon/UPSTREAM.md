# Upstream Source: `amikrop/pygammon`

- **Repository**: `https://github.com/amikrop/pygammon`
- **Commit SHA**: `411c61129821c738ea494e41ceee2561deb8c584`
- **Short SHA**: `411c61129821`
- **Version**: `0.0.3`
- **Author**: Aristotelis Mikropoulos (`amikrop@gmail.com`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Language**: Python (stdlib only; Python >= 3.10)
- **Batch**: Batch 62 `PASS_CORE` candidate

## Integration Notes

- Unmodified upstream package copied to `upstream/pygammon/` (`__init__.py`, `core.py`, `exceptions.py`, `structures.py`).
- Every move sequence selected by the baseline, TAS, and fixed opponent policies is executed and verified step-by-step through `pygammon.core.Game.move(die_index, source)`.
- Upstream `Game.roll_dice()` and `run()` use `random.randint`/`random.choice` for dice; the adapter injects deterministic seeded dice (`random.Random(seed)`) directly onto `game.dice` with zero ambient randomness or timing calls.
- Upstream `Game._get_move_count()` mutates a single deep-copied `Game` instance across loop iterations rather than cloning per branch; the adapter therefore computes exact legal full-turn move sequences (maximizing dice used, canonicalizing state transpositions) using a lightweight mirror that strictly matches `Game.move()` rules, including upstream's bearing-off rule (any home-board piece may bear off when `destination < 0` for `Side.FIRST` or `destination >= 24` for `Side.SECOND`).
- Side convention: `Side.FIRST` (0, moves `23 -> 0`, home `[0..5]`, bar `24`) is the evaluated agent; `Side.SECOND` (1, moves `0 -> 23`, home `[18..23]`, bar `-1`) is the fixed deterministic opponent.
