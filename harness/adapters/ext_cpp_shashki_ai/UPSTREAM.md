# Upstream: `mpcal/shashki-ai`

- **Repository:** https://github.com/mpcal/shashki-ai
- **Language:** C++17
- **License:** MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Commit SHA:** `76ba4f38e666e073f6b6d507a1d13c13963d7577`
- **Smoke Screen:** Batch 63 `PASS_CORE`
- **Adapter ID:** `ext_cpp_shashki_ai`

## Build & Offload

Compiled and verified on `pro5kvrdma2` (`nice -n 10`, `g++ 11.4.0`, zero GPU, `/dev/shm/shashki_ai_work`, cleaned after run):

```bash
nice -n 10 g++ -std=c++17 -O2 -Isrc_repo/include driver.cpp \
  src_repo/src/board.cc src_repo/src/game_history.cc src_repo/src/game.cc \
  src_repo/src/valuation.cc src_repo/src/strategies/random.cc \
  src_repo/src/generated/do_move.cc src_repo/src/generated/valid_moves.cc \
  src_repo/src/generated/valid_capturing_moves_from.cc -o driver
```

## Evaluation Setup

- **Engine:** Core bitboard Russian Checkers (Shashki) rules (`board_valid`, `valid_moves`, `valid_capturing_moves_from`, `do_move`, `GameHistory`).
- **Positions (8 deterministic):** `pos01_std_open`, `pos02_open_black`, `pos03_center_mid`, `pos04_tactical_mid`, `pos05_promo_race`, `pos06_king_duel`, `pos07_endgame`, `pos08_flank_black`.
- **Opponent:** Fixed deterministic negamax alpha-beta (`opp_depth=3`, material evaluation).
- **Policies (2):**
  - `baseline_depth1`: depth-1 material-only search (`0W / 1D / 7L`, avg margin `-6.50`, avg nodes `66.8`).
  - `tas_depth5_pos`: depth-5 alpha-beta with positional + material evaluation (`4W / 2D / 2L`, avg margin `+2.25`, avg nodes `28503.9`).
- **Scoring:** `material_margin` (men = 1, kings = 2, higher is better); `solved: true` only on win.
- **Verification:** 16/16 runs passed 100% double-run match on `determinism_hash`, `actions_sha256`, and `state_sha256` (`sha256:`-prefixed).
