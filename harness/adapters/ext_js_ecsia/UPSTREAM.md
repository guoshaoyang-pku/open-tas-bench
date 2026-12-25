# Upstream Source: andymai/ecsia (Echo Survivors demo)

- **Repository**: `https://github.com/andymai/ecsia`
- **Commit**: `66c01811`
- **License**: MIT
- **Genre**: Top-down retro-CRT time-loop survivors (`demo/` — Echo Survivors)
- **Determinism**: Pure headless serial ECS (`demo/src/sim/world.ts` `buildLife` + `@ecsia/kit`) driven at fixed 60 Hz (`DT = 1/60`, `LOOP_TICKS = 5400`, `BOSS_TICK = 4320`). Uses mulberry32 PRNG and portable polynomial `sin1`/`cos1` (no `Math.sin`/`Math.cos`/`Math.pow`/`Math.hypot` in sim). Built-in FNV-1a 32-bit state hash (`life.hash()`), wrapped in SHA-256 over canonical run summary + action stream SHA-256.
- **Controls**: 8-way + idle stream (`0 = idle`, `1..8 = E, NE, N, NW, W, SW, S, SE` CCW). All progression is positional (gems: heal `+30 HP`, power-up `pow += 1`, nova clearing `NOVA_RADIUS = 72`; no menus).

## Reproducing (on `pro5kvrdma2`)

```bash
cd /tmp/open-tas-ext-batch37/andymai__ecsia
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  ./node_modules/.bin/esbuild /tmp/open-tas-ext-batch37-work/ext_js_ecsia/run_all.ts \
  --bundle --format=esm --platform=node --target=node22 \
  --outfile=/tmp/open-tas-ext-batch37-work/ext_js_ecsia/run_all.mjs
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  node /tmp/open-tas-ext-batch37-work/ext_js_ecsia/run_all.mjs
```

`run_all.ts` runs `baseline_reactive` and `tas_kiting_opt` (64 deterministic parameter trials per seed) on seeds `42` and `99`, records exact per-tick inputs losslessly as `[dir, count]` RLE runs, and verifies every saved replay using Echo Survivors' native replay mode (`liveDir: null, streams: [decodedStream]`), asserting exact matches on `ticks`, `survived`, `bossDown`, `kills`, `playerHp`, `playerPow`, `fnv_state_hash`, `actions_sha256`, and `determinism_hash`.
