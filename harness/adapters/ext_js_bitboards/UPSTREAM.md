# ext_js_bitboards — Upstream Metadata

- **Upstream repo:** `cdag22/BitBoards`
- **Upstream URL:** https://github.com/cdag22/BitBoards
- **Commit SHA:** `fe88c5c448b2642f42575a77176c4b331ad1db25` (`fe88c5c448b2`)
- **License:** MIT (`LICENSE.upstream`, Copyright (c) 2019 Cj D'Agostino)
- **Runtime:** Zero-dependency pre-built `bitboards.js` running directly on Node.js v22.24.0
- **RNG / DOM:** 0 RNG calls, 0 DOM calls
- **Exports:** `BitBoard`, `ChessBitBoard`, `ConnectFourBitBoard`

## Adapter Design

- `engine.mjs` wraps upstream `ConnectFourBitBoard` for authoritative 6×7 Connect Four state encoding (7 bits per column with row-6 sentinel bit) and win checking (`ConnectFourBitBoard.isWin` with directions `[1, 7, 6, 8]`), cross-verified on every ply against the fast 64-bit `BigInt` mirror used inside the search tree.
- `scenarios.mjs` defines 8 diverse, strictly legal, non-terminal Connect Four positions (empty opening, contested center, immediate tactical win, forced block/counter-threat, double-threat setup, diagonal midgame, parity battle endgame, and tight 12-empty endgame).
- `solver.mjs` compares:
  - `baseline_greedy_c1`: deterministic 1-ply win/block with center-first tie-break (`[3, 2, 4, 1, 5, 0, 6]`).
  - `tas_alphabeta_id_d8`: deterministic iterative-deepening negamax with alpha-beta pruning (up to depth 8), transposition table, center-first ordering, and bitboard threat/parity evaluation.
  - Against fixed deterministic opponent `opp_tactical_d4` (depth-4 negamax alpha-beta).
- `run_and_verify.mjs` runs every scenario × agent pair twice on `pro5kvrdma2` (`/dev/shm/bitboards_work`), asserts exact match on `determinism_hash`, `actions_sha256`, and `state_sha256`, and writes `submissions/runs/ext_js_bitboards_*.json`.
