# Upstream Metadata — `ext_ts_tafl`

- **Repository**: https://github.com/demircancelebi/tafl
- **Commit SHA**: `0051d73b2bb2c2969a5982bbe03aa27f80ecb189` (short: `0051d73b2bb2`)
- **License**: MIT (`LICENSE.upstream` / `upstream/LICENSE`)
- **Language / Runtime**: TypeScript (`upstream/src/index.ts`), executed directly under Node.js v22.24.0 with `--experimental-transform-types`
- **Batch 54 Smoke Status**: `PASS_CORE`
- **Determinism Audit**:
  - `Math.random`: 0 occurrences
  - `Date.now` / `performance.now`: 0 occurrences
  - DOM dependencies: 0 occurrences
  - `tafl.act(state, action)` clones board/actions immutably
- **Adapter Scope**:
  - Wraps the unmodified `upstream/src/index.ts` engine (`Tafl`, `TaflBoard`, `TaflRule`, `TaflRuleSet`, `TaflSide`, `TaflRepetitionOutcome`, `Piece`)
  - 8 curated scenarios spanning Brandubh 7x7, Tablut 9x9, and Classic Hnefatafl 11x11 across Attacker/Defender sides, corner-escape vs edge-escape rulesets, 2-side vs 4-side king capture, and tactical midgame/endgame setups
  - Benchmarks `baseline_greedy_d1_v1` (depth-1 greedy) vs `tas_alphabeta_id_v1` (deterministic iterative-deepening alpha-beta search with fixed node/depth budget, zero wall-clock cutoffs) against a fixed deterministic opponent (`opp_ab_d2_v1`)
  - Verified with full double-run determinism (`determinism_hash`, `actions_sha256`, `state_sha256`) on `pro5kvrdma2` (`nice -n 10`, zero GPU)
