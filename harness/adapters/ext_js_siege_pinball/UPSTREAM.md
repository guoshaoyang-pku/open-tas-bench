# Upstream Provenance: `ext_js_siege_pinball`

- **Repository**: `https://github.com/ArsalanRC/siege`
- **Commit**: `535298ffa42fb1bca3a4861281f907e4714e9a32`
- **License**: MIT (`LICENSE`)
- **Batch**: Batch 45 #1
- **Package**: `@arsalanrc/siege` v0.1.0 (zero runtime dependencies, pure TypeScript multi-table pinball engine)
- **Tables**: `siege`, `nova`
- **Engine used (unmodified headless TS)**: `src/engine/game.ts`, `src/engine/tables/index.ts`, `src/engine/flipper.ts` (and transitive pure-TS engine modules) loaded directly via Node.js v22.24.0 `--experimental-transform-types` + `module.registerHooks` mapping `.js` specifiers to `.ts` — zero `npm install`, zero bundler, zero upstream source edits.
- **Determinism note**: Zero `Math.random` / `Date.now` usage in the engine; 104/104 upstream tests reported passing. Every run uses a fixed 60 Hz timestep (`DT = 1/60`, `MAX_TICKS = 10800` = 180 s per 3-ball game).

## Usage (on `pro5kvrdma2`)

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" \
  nice -n 10 node --experimental-transform-types \
  /dev/shm/siege_pinball_work/adapter.mjs \
  /dev/shm/siege_pinball_work/siege \
  /dev/shm/siege_pinball_work/runs \
  /dev/shm/siege_pinball_work/summary.json
```

## Policy Comparison

- **Scoring (`higher_is_better: true`)**: Official upstream pinball score (`pinball_score`), with `BALLS_PER_GAME = 3`, `PLUNGER_CHARGE_TIME = 1.1` s, `FLIPPER_LENGTH = 130`.
- **Baseline (`baseline_no_flip_auto_plunge`)**: Auto-plunge with fixed 50-tick hold (~0.7576 charge), flippers never pressed.
- **Reactive (`baseline_reactive_flipper`)**: Same fixed 50-tick auto-plunge, triggers left/right flipper for 8 ticks when the ball enters the flipper strike zone with downward velocity.
- **TAS (`tas_flipper_timing_search`)**: Deterministic state-snapshot lookahead planner. Sweeps 7 plunger charge durations (`[18, 26, 34, 42, 50, 58, 66]` ticks, 360-tick rollout) per ball and searches frame-exact flipper timing `(side, delay, hold)` (`delays = [0, 2, 4, 6, 9, 12, 16]`, `holds = [6, 12]`, plus `none`, 180-tick rollout with reactive continuation) whenever the ball approaches the flippers.
- **Verification**: Every run executed twice from scratch (exact match on `determinism_hash`, `actions_sha256`, `state_sha256`, `final_score`, `ticks`, and `actions.length`) plus an independent replay from a fresh `createGame(tableId)` using only the recorded discrete input-change events (`actions`).
