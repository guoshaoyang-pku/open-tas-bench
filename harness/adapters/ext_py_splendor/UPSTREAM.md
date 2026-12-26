# Upstream Attribution — `ext_py_splendor`

- **Repository**: `dsmiller95/SplendorSimulator`
- **URL**: https://github.com/dsmiller95/SplendorSimulator
- **Pinned Commit SHA**: `0157ce7027880912219a688c665dd63632a1f42f` (`0157ce702788`)
- **License**: MIT License (Copyright (c) 2022 Dmiller; full text preserved in `upstream/LICENSE`)
- **Language / Runtime**: Pure Python stdlib (zero torch/flask/pytest dependencies used)
- **Batch 53 Smoke Status**: `PASS_CORE` (`external_smoke_batch53.{json,md}`)

## Vendored Files (`./upstream/`)

Unmodified core simulation modules extracted from commit `0157ce7027880912219a688c665dd63632a1f42f`:
- `LICENSE`, `README.md`
- `game_data/cards.csv`, `game_data/piece_counts.csv`, `game_data/game_config_data.py`
- `game_model/actor.py`, `game_model/card.py`, `game_model/game.py`, `game_model/game_runner.py`, `game_model/noble.py`, `game_model/resource_types.py`, `game_model/turn.py`, `game_model/turn_actions.py`
- `utilities/print_utils.py`, `utilities/subsamples.py`

## Adapter Notes

- `game_model/turn.py` loads `./game_data/cards.csv` relative to cwd at import time, so `adapter.py` temporarily `chdir`s into `upstream/` during import and restores cwd immediately.
- Upstream `Game.clone()` omits copying `turn_n`; `adapter.py` wraps it in `clone_game()` to preserve `turn_n` during lookahead without mutating upstream files.
- All game transitions are executed and validated through upstream `Turn.validate()` and `game_model.game_runner.step_game()`.
- Standard Splendor end-of-round win condition (`>= 15` VP triggers round completion; tie-breaker is fewest purchased cards; otherwise draw).
- Benchmark compares `greedy_vp_baseline` (immediate VP/affordability heuristic, zero lookahead) vs `tas_lookahead_beam` (deterministic 3-round beam lookahead) against fixed deterministic opponent `opp_fixed_balanced`.
