# Upstream Metadata: `ext_py_cribbage`

- **Repository**: `wroberts/cribbage`
- **URL**: https://github.com/wroberts/cribbage
- **Commit SHA**: `da19a3717542a9800fe670ab2690667564f3d9a3`
- **License**: MIT (`UPSTREAM_LICENSE`, verbatim copy of upstream `LICENSE`)
- **Language / Runtime**: Python 3 / C11 (zero external dependencies; tested on Python 3.10.12 + `gcc 11.4.0`)
- **Batch**: External smoke Batch 62 (`PASS_CORE`, rank 7)
- **Upstream Files Vendored** (unmodified under `upstream/`):
  - `LICENSE` — MIT license text
  - `README.rst` — upstream README
  - `pyproject.toml` — upstream package metadata
  - `cribbage/__init__.py` — package init
  - `cribbage/cards.py` — card encoding (0..51), deck utilities, `KEEP_COMBINATIONS`, `unseen_cards`
  - `cribbage/cribbage_score.c` / `cribbage_score.h` — C11 hand and play scorer
  - `cribbage/cribbage_score.py` — pure Python hand and play scorer
  - `cribbage/scoring.py` — scoring facade (C extension if built, else pure Python)
  - `cribbage/pegging.py` — `PegState`, `PegView`, `Sequence`, `Play`, `Go` events
  - `cribbage/player.py` — `CribbagePlayer`, `DiscardView`, `Policy`, `PolicyPlayer`
  - `cribbage/round.py` — `Deal`, `Round` (deal, nibs, play, show)
  - `cribbage/game.py` — `Game` (121-point game loop, `award_points`)
  - `cribbage/discard_policy.py` — upstream discard policy interfaces
  - `cribbage/pegging_policy.py` — upstream pegging policy interfaces

## Integration Notes

1. **Deterministic RNG**: Each game instantiates upstream `Game(players, rng=random.Random(rng_seed))`, making the opening dealer, every round shuffle, and every starter cut 100% deterministic and reproducible across double runs.
2. **Scoring Backend**: Uses upstream pure-Python `cribbage.scoring` (`cribbage_score.py`) for portable zero-build replay reproducibility, and `cribbage_score.c` is separately compiled with `gcc -std=c11 -O2 -shared -fPIC` on `pro5kvrdma2` and cross-verified for exact parity with Python scoring.
3. **Policies**:
   - **Opponent (`fixed_opp`)**: Deterministic greedy hand-only EV discard (first-seen tie-break) + deterministic immediate `score_play` pegging (lowest-card tie-break).
   - **Baseline (`baseline`)**: Naive first-legal discard (`view.hand[:2]`) and first-legal pegging (`view.legal[0]`).
   - **TAS (`tas`)**: Exact expected hand EV over all 46 unseen starters plus deterministic Schell-style crib EV adjustment (`+` for dealer, `-` for opponent) for discarding, and exact analytic 2-ply `Greedy2` expected-reply lookahead with cribbage pegging defense heuristics (avoid leading 5s or leaving count 5/21, value 15/31/pairs/runs/go-pressure) for pegging.
4. **Action Trace**: Wraps player decisions and records every `discard`, `play` (with pegging count and points), and `show` outcome in chronological order for full replay hashing (`actions_sha256`, `state_sha256`, `determinism_hash`).
