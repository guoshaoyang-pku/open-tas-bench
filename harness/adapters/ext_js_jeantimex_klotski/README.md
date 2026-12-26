# ext_js_jeantimex_klotski

open-tas-bench adapter for [`jeantimex/klotski`](https://github.com/jeantimex/klotski) (MIT, commit `6e54380cd881e72da74e61df1dda07ebc0e695b0`).

## Upstream Snapshot
- `vendor/klotski.js` — unmodified upstream `src/klotski.js`
- `vendor/hrd-games.json` — unmodified upstream `src/hrd-games.json`
- `vendor/LICENSE` — unmodified upstream MIT license

## Adapter Files
- `levels.js` — 8 curated 5×4 Hua Rong Dao / Klotski puzzles (including classic 横刀立马 and famously unsolvable 走投无路)
- `engine.js` — pure deterministic simulator, canonical/mirror state hashing, and independent action replay verifier
- `solver.js` — weaker baseline (`baseline_greedy_dfs_20k`, bounded greedy DFS without mirror symmetry) vs optimal deterministic TAS solver (`tas_opt_bfs_mirror`, upstream BFS with left-right mirror symmetry and seeded mulberry32 PRNG for Zobrist initialization)
- `cli.js` — runs both solvers with double-run determinism verification (`determinism_hash`, `actions_sha256`, `state_sha256`) and emits replay JSONs

## Usage
```bash
node harness/adapters/ext_js_jeantimex_klotski/cli.js [output_dir]
```

## Notes
- Upstream `initZobristHash()` uses `Math.random()`. The adapter deterministically seeds `Math.random` with `mulberry32(42)` for the duration of each `solve()` call and restores it in a `finally` block.
- Every emitted solution is independently replayed step-by-step through `engine.js` to verify bounds, non-overlap, legality, and the escape condition `block0.row === 3 && block0.col === 1`.
- Top-level `solved` is propagated into `extra.solved` on every replay. `metric_label` is `moves_to_solve` (`higher_is_better: false`).
