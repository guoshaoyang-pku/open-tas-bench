# Upstream Metadata: `ext_cpp_catchup_hex`

- **Upstream Repository:** `https://github.com/AlteaMaastricht/catchup-ai-engine`
- **Commit SHA:** `a650585abaead9464efc8cf1323f25f850162e29` (short: `a650585abaea`)
- **Language:** C++17
- **License:** MIT (`UPSTREAM_LICENSE`, copied verbatim from upstream `LICENSE`)
- **Copyright:** `Copyright (c) 2026 Arthur J. Maarschalkerweerd`
- **Genre:** Catchup hex board game (side 5, 61 hex cells) negamax alpha-beta engine
- **Batch Source:** `external_smoke_batch61.{json,md}` (`PASS_CORE`, rank 2)

## Adaptation Notes

- Links **unmodified** upstream `src/state.cpp`, `src/search.cpp`, and `src/position.cpp` directly with `g++ -O2 -std=c++17 -Isrc`.
- Excludes standalone CLI/UI/C-API entrypoints (`main.cpp`, `bench.cpp`, `match.cpp`, `c_api.cpp`, `ui.cpp`).
- Runs with pure depth bounds (`move_wall = 0.0`, `use_stable_stop = false`, `use_opening_book = false`, generous `time_limit = 3600.0`) and `tt_bits = 16` to eliminate wall-clock timeout nondeterminism.
- Uses `catchup::random_position(seed, stones, true)` to generate 8 deterministic starting positions spanning early opening through late tactical endgame on the 61-cell hex board.
- Evaluates 2 policies against a fixed deterministic opponent (`opp_depth = 3`):
  - `baseline_depth1`: shallow 1-ply negamax alpha-beta (`max_depth = 1`).
  - `tas_depth5`: deeper 5-ply negamax alpha-beta (`max_depth = 5`).
- Primary metric: `largest_group_margin` (`policy_largest - opp_largest`, `higher_is_better: true`). `solved: true` is recorded strictly when `state.terminal_score(tas_player) > 0` (exact lexicographic group-size tie-break win per `GameState::compare_final()`).
