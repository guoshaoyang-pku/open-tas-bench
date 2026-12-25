# Upstream Source: forbiddenlink/briarwake (Rootwyrm Remake)

- **Repository**: `https://github.com/forbiddenlink/briarwake`
- **Commit**: `c47bf1cc`
- **License**: MIT
- **Genre**: Centipede-style arcade shooter (25x25 grid, procedural waves, Thornworm centipede, Orrin weaver/spider, Dripper flea, Skitter, UFO bonus ship, classic Yummies/Bloom power-ups)
- **Determinism**: Pure headless `src/game/Engine.ts` (`Engine`) driven at fixed 60 Hz (`1/60` s) with built-in seeded PRNG (`src/game/RNG.ts` `makeRng(seed)`) and no wall-clock reads inside `Engine.tick` (verified by upstream `tests/engine.determinism.test.ts`). Uses upstream `tests/helpers/fakeDom.ts` with zero DOM/RAF rendering overhead.

## Action Alphabet

Per-tick string token combining held keys:
- `L`: `ArrowLeft`
- `R`: `ArrowRight`
- `U`: `ArrowUp`
- `D`: `ArrowDown`
- `F`: `Space` (fire)
- `.`: no input

## Reproducing (on `pro5kvrdma2`)

```bash
cd /tmp/open-tas-ext-batch38/forbiddenlink__briarwake
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  /tmp/open-tas-ext-batch37/ErikHellman__Fimbulvetr/node_modules/.bin/tsx \
  /tmp/open-tas-ext-batch38-work/ext_js_briarwake/run_all.ts
```

Replay verification of a single submission JSON:

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  /tmp/open-tas-ext-batch37/ErikHellman__Fimbulvetr/node_modules/.bin/tsx \
  /tmp/open-tas-ext-batch38-work/ext_js_briarwake/adapter.ts \
  --replay /tmp/open-tas-ext-batch38-work/runs/ext_js_briarwake_tas_optimal_seed42.json
```
