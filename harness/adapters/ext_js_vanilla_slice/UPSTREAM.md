# Upstream Provenance: `ext_js_vanilla_slice`

- **Repository**: `https://github.com/RohanFredriksson/vanilla-slice`
- **Commit**: `67279ac9144063079effaa4657188604bb51029c`
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 44 #3
- **Engine used (unmodified headless TS)**: `@vanilla-slice/core` facade (`packages/core/src/index.ts`, re-exporting `math`, `geometry`, `spatial`, `physics`, `materials`, `interactions`, `slicing`, and `fracture`) loaded directly via Node.js v22.24.0 `--experimental-transform-types` + `module.registerHooks` reading `tsconfig.base.json` path aliases — zero `npm install`, zero bundler, zero upstream source edits.
- **Determinism note**: Zero `Math.random` / `Date.now` / `performance.now` / DOM usage anywhere in `packages/`. The 4 `Math.random` calls in the browser demo (`apps/slicing-game/src/main.ts`) are replaced in the adapter spawner with upstream `createRng(seed)` from `@vanilla-slice/fracture`.

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-transform-types \
  /dev/shm/vanilla_slice_work/adapter.mjs \
  /dev/shm/vanilla_slice_work/repo \
  /dev/shm/vanilla_slice_work/runs \
  /dev/shm/vanilla_slice_work/summary.json
```

## Policy Comparison

- **Setup**: 60 Hz fixed timestep (`DT = 1/60`), `TOTAL_TICKS = 900` (15s), `gravity = [0, -9.81, 0]`, `watermelon` material (`density: 0.9, toughness: 1e6, brittleness: 0.2, restitution: 0.1, friction: 0.6`), `SPAWN_INTERVAL = 45`, `MAX_WAVES = 18` (27 whole watermelons per seed), blade `HALF_LEN = 3.0`, `HALF_THICK = 0.6`, `HALF_DEPTH = 1.5`, `COOLDOWN_TICKS = 15`. Deterministic seeds: `42`, `99`.
- **Scoring (`higher_is_better: true`)**: `gen0` whole fruit sliced `+100`, `gen1` fragment sliced `+25`, multi-slice combo in a single swipe (`hits >= 2`) `+50 * (hits - 1)`.
- **Baseline (`baseline_periodic_horizontal`)**: Blind periodic horizontal swipe centered at `(0, 0)` with `angle = 0` every 30 ticks.
- **TAS (`tas_lookahead_combo`)**: Frame-accurate oriented blade planner enumerating pairwise line cuts through live `gen <= 1` entity centroids and single-entity cuts across 6 angles, with rise/urgency wait timing to maximize multi-cut combos and slice every whole fruit.
- **Verification**: Every run executed twice from scratch (checking exact `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, and `actions.length`) plus an independent tick-by-tick replay from a fresh `World` and `createRng(seed)` using only the recorded discrete slice actions.
