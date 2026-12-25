# Upstream Provenance: `ext_js_slopsweeper`

- **Repository**: `https://github.com/mrybok/SlopSweeper`
- **Commit**: `0bb1536ec23844621b268d4e513bce7e9d02615831a5dfb5a1e8a6c267a72ac0`
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 45 #7
- **Engine used (unmodified headless TS)**: `src/core/` (`game.ts`, `board.ts`, `boards.ts`, `rng.ts`, `types.ts`, `solver/index.ts`, `policy/index.ts`) loaded directly via Node.js v22.24.0 `--experimental-transform-types` + `module.registerHooks` resolving extensionless relative `.ts` / `/index.ts` imports — zero `npm install`, zero bundler, zero upstream source edits.
- **Determinism note**: Zero `Math.random`, `Date.now`, `performance.now`, or DOM usage in `src/core/`. Mine placement uses upstream's seeded mulberry32 (`createRng(seed)`) and policy tie-breaking uses a separate seeded stream `createRng((seed ^ 0x9e3779b9) >>> 0)`.

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-transform-types \
  /dev/shm/slopsweeper_work/adapter.mjs \
  /dev/shm/batch45_work/mrybok__SlopSweeper \
  /dev/shm/slopsweeper_work/runs \
  /dev/shm/slopsweeper_work/summary.json
```

## Policy Comparison

- **Scoring (`higher_is_better: true`)**: `safe_tiles_opened` (`openCount`, winning = `rows * cols - mines`). Honest `solved: false`, `status: "lost"`, and `exploded` tile index are preserved on losses.
- **Baseline (`baseline_certain-centre` / `baseline_certain-corner`)**: Upstream's certainty-only policy (`certain-centre` for `start=area`, `certain-corner` for `start=tile`). Opens proven-safe tiles and avoids proven mines, but picks randomly among remaining tiles with zero probability weighting, zero lookahead, and zero endgame search.
- **TAS (`tas_exact_trade-centre` / `tas_exact_trade-corner`)**: Upstream's exact probability + progress lookahead + exact endgame layout search policy (`trade-centre` for `start=area`, `trade-corner` for `start=tile`).
- **Curated 8 scenarios** (canonical seeds `42`, `99`, `1337`, `7` across `easy`, `normal`, `difficult`, and `custom_dense_12x12_m28`): both policies win `5/8` on these specific 8 seeds (`easy` and `normal` all won; `difficult_area_s1337` baseline exploded at 16/381 while TAS cleared 381/381; `difficult_area_s42` baseline got lucky at 381/381 while TAS lost at 323/381; `difficult_tile_s99` and `custom_dense_12x12_m28_area_s7` lost for both).
- **50-seed aggregate probe (`difficult/area`, seeds `1..50`)**: `certain-centre` won **19/50 (38%)** with avg `321.5/381` safe tiles opened vs `trade-centre` winning **30/50 (60%)** with avg `361.0/381` safe tiles opened (`+22 pp` win rate, `+39.5` safe tiles).
- **Verification**: Every curated run executed twice from scratch (checking exact `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, `frames_or_moves`, and `solved`) plus an independent action-only replay from a fresh `createGame(config, seed, start)` with no solver.
