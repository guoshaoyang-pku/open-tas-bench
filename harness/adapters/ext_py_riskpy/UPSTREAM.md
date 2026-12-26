# Upstream: Mouwrice/RiskPy

- **Repository**: https://github.com/Mouwrice/RiskPy
- **Commit SHA**: `6215030b432d8eccdc6f4f90cac93e1ccc533531` (short: `6215030b432d`)
- **Language**: Python (stdlib only with `tqdm` stub)
- **License**: MIT (`UPSTREAM_LICENSE`, copied verbatim from `LICENSE`)
- **Smoke Batch**: Batch 62 rank 12 (`PASS_WITH_SHIM`)
- **Adapter ID**: `ext_py_riskpy`

## Shims & Determinism Notes

No upstream source files in `upstream/src/` are modified. `adapter.py` applies lightweight runtime shims:

1. **`tqdm` stub**: `upstream/src/game.py` imports `tqdm.trange`, which is not required at runtime in headless mode. A minimal `tqdm` module providing `trange = range` is inserted into `sys.modules` before importing `game`.
2. **Seeded RNG & Deterministic Iteration**: Upstream `RandomPlayer` iterates directly over Python `set` objects (`self.territories`), whose iteration order varies across processes due to hash randomization. All adapter policies (`DeterministicRandomOpponent`, `BaselineGreedyPlayer`, `TasStrategicPlayer`) iterate strictly in sorted `territory.id` order and use a seeded `random` stream (`random.seed(seed)` before each run) so `dice.player_rolls_dice` and all tie-breaks are 100% reproducible.
3. **Headless Turn Loop**: `adapter.py` invokes upstream `ClassicBoard`, `Game.setup(verbose=False)`, `Game.accumulate_armies`, `Game.simulate_attack`, and `execute_free_move` directly, avoiding wall-clock timing output and cleanly stopping when `game.game_over` becomes `True` or `max_turns` is reached.

## Known Upstream Quirks (Preserved Unmodified)

- `ClassicBoard` initializes Europe with `size=6` even though it has 7 territories.
- `Game.simulate_attack` assigns `defender.player = attacker.player` before decrementing `defender.continent.players[defender.player.id]`, so upstream `continent.players` counts do not update on capture. `TasStrategicPlayer` computes true continent ownership dynamically from `board.territories`.
- `Game.simulate_attack` sorts dice ascending instead of descending.
- `Game.accumulate_armies` omits the `f` prefix on one verbose log string.
