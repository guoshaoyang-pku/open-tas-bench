# Upstream Provenance: `ext_js_tripodxu_board_games`

- **Repository**: `https://github.com/tripodxu/board-games`
- **Commit**: `b54445e78277b9da4c085b3a1339cb6e7a2f370e`
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 40 #3
- **Engines used (unmodified headless TS)**: `src/core/engines/checkers.ts`, `src/core/engines/xiangqi.ts`, `src/core/engines/chess.ts` (loaded via `src/core/registry.ts` under Node.js v22.24.0 `--experimental-strip-types`)
- **Determinism note**: Zero `Math.random` / clock / DOM usage in the game rules engines (`newGame`, `getLegalMoves`, `applyMove`, `getStatus`, `moveFromNotation`). Upstream `mockPick` calls `rnd()`, so the adapter drives both the baseline and fixed opponent with a deterministic `mulberry32` PRNG seeded from `rng_seed`.

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-strip-types \
  adapter.mjs /tmp/open-tas-tripodxu-work/runs
```

## Policy Comparison

- **Baseline (`baseline_greedy_1ply`)**: 1-ply greedy heuristic mirroring upstream `mockPick` (material capture, promotion, check/mate bonus) with seeded `mulberry32` tiebreaker.
- **TAS (`tas_id_alphabeta_d{D}`)**: Iterative deepening negamax alpha-beta with transposition table, move ordering (TT move, MVV-LVA captures, promotions, castling), and game-specific positional/advancement evaluation (`checkers`: depth 6, max 80k nodes; `xiangqi` / `chess`: depth 3, max 60k nodes).
- **Fixed Opponent**: Deterministic 1-ply greedy `mulberry32(seed ^ 0x9e3779b9)` playing side 2 (`b`).
- **Verification**: Every run is executed twice from scratch (fresh state, PRNG, TT) and action-replayed through `moveFromNotation` + `applyMove`, checking exact `determinism_hash`, `actions_sha256`, `final_score`, and `frames_or_moves`.
