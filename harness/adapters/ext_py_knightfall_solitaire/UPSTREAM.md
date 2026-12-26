# Upstream Provenance: `knightfall-cs/solitaire-ai`

- **Repository**: https://github.com/knightfall-cs/solitaire-ai
- **Commit**: `2c7784ae00e446b73317e75416b35770feb4d5a1` (`2c7784ae00e4`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Batch**: Batch 66 `PASS_CORE`
- **Engine**: Pure-Python Klondike Solitaire (Draw-3) engine in `solitaire_engine.py` (`SolitaireEngine`, stdlib only; no `pygame`, `matplotlib`, or `numpy` dependency).

## Adapter Notes

- Deals are generated deterministically by seeding Python's `random.seed(rng_seed)` before constructing `SolitaireEngine()`.
- Eight sequential canonical deals: `deal_10000` through `deal_10007` (seeds `10000`–`10007`, matching upstream `benchmark.py`'s default `--start-seed 10000`).
- Action stream encodes engine moves as colon-delimited strings: `draw_stock`, `waste_to_foundation`, `tableau_to_foundation:<src>`, `waste_to_tableau:<dst>`, `tableau_to_tableau:<src>:<card_idx>:<dst>`.
- Agents:
  - `baseline`: Naive fixed-order greedy Klondike player (no sub-stack search, no cycle avoidance, no lookahead).
  - `tas_solver`: Runs upstream's AI solver (`SolitaireEngine.get_ai_best_move()`) first; if unsolved, runs deterministic best-first lookahead search over legal moves with full state deduplication (up to `12,000` expanded nodes).
- Every emitted replay JSON is **double-run verified** from a fresh `SolitaireEngine()` seeded with `rng_seed`, confirming exact equality of `final_score`, `solved`, `actions_sha256`, and `determinism_hash`.
