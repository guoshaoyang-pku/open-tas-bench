# Upstream Metadata: `ext_py_baronet2_backgammon`

- **Repository**: `baronet2/Backgammon`
- **URL**: https://github.com/baronet2/Backgammon
- **Commit SHA**: `58b8b30c9903dbd224587c54890f4402ae4539da`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Copyright**: Copyright (c) 2021 Ethan Baron
- **Language / Runtime**: Python 3 (zero external dependencies; tested on Python 3.10.12)
- **Batch**: External smoke Batch 58 (`PASS_WITH_SHIM`, rank 7)
- **Upstream Files Vendored** (unmodified under `upstream/`):
  - `board.py` — `Backgammon` board state, move validation, hit/bar logic, bearing off, turn generation
  - `dice.py` — `roll_die()`, `roll_dice()` using `random.randint(1, 6)`
  - `game.py` — `BackgammonGame` interactive CLI loop and `prompt_for_input_from_list`
  - `main.py` — CLI entry point
  - `LICENSE` — MIT license text
  - `README.md` — upstream README

## Shims & Integration Notes

1. **Dice RNG Determinism**: `dice.roll_die()` and `dice.roll_dice()` are monkey-patched to draw from a per-game `random.Random(rng_seed)` instance so every game's opening roll and dice stream are 100% deterministic and reproducible across double runs.
2. **Stdin Prompt Shim**: `game.prompt_for_input_from_list(options)` is shimmed to feed queued `(start, end)` selections deterministically without blocking on `input()`.
3. **Immutable `START_BOARD` Copy**: Upstream `Backgammon.__init__` assigns `self.board = start_board` directly without copying, so the adapter always passes `list(Backgammon.START_BOARD)`.
4. **Fast Deduplicated Legal-Turn Generation**: Upstream `Backgammon.generate_valid_turns` does not deduplicate intermediate states on doubles (e.g., 4 identical dice). The adapter deduplicates intermediate `(board_tuple, remaining_dice)` states while enforcing the exact upstream move rules (`valid_move`, `move`, max-dice-count, max-dice-sum / larger-die rule) and applies every selected move directly on an unmodified `upstream.board.Backgammon` instance.
5. **Iterative Turn Loop**: Upstream `BackgammonGame.turn()` / `flip_turn()` uses mutual recursion; the adapter drives turns iteratively over `upstream.board.Backgammon` with a generous `max_turns` safety cap.
