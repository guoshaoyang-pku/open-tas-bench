# ext_js_pocket_turbo_kingdom

Headless deterministic Node.js / Rapier3D adapter and TAS solver for [`zhangxiaohe-2016/pocket-turbo-kingdom`](https://github.com/zhangxiaohe-2016/pocket-turbo-kingdom) (MIT, commit `f1dadd1434cf`).

## Architecture

- Wraps the upstream `FixedStep` (60 Hz, `dt = 1/60`), `Track`, `KartPhysics`, `RaceManager`, and `AIDriver` directly without altering any game physics.
- Runs headlessly in Node.js v22 with `@dimforge/rapier3d-compat` (no Three.js DOM / browser required; `scene` omitted).
- Bundled with `esbuild` into `dist/adapter.mjs`.
- Action encoding per 60 Hz tick: `throttle(0|1),brake(0|1),steer(-1.00..1.00),drift(0|1),jump(0|1)`.
- Replay verification re-runs the recorded `actions` array from scratch inside a fresh `RAPIER.World` and asserts exact match on `final_score`, `frames_or_moves`, `resets`, `determinism_hash`, and `actions_sha256`.

## Build

```bash
cd <upstream-pocket-turbo-kingdom>
NODE_PATH="$PWD/node_modules" ./node_modules/.bin/esbuild \
  /path/to/adapter.ts \
  --bundle --platform=node --main-fields=module,main \
  --format=esm --target=node22 \
  --outfile=/path/to/dist/adapter.mjs \
  --external:node:*
```

## CLI Usage

```bash
# Baseline (upstream AIDriver)
node dist/adapter.mjs --mode baseline --kart pip --seed 42 --out out.json

# TAS lookahead + shortcut + boost + drift + air-trick solver
node dist/adapter.mjs --mode tas --kart pip --seed 42 --config '{...}' --out out.json

# Parameter optimization sweep + coordinate refinement (enforces 0 resets)
node dist/adapter.mjs --mode optimize --kart pip --seed 42

# Independent double-run replay verification
node dist/adapter.mjs --mode verify --replay out.json
```
