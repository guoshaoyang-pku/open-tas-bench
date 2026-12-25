# Upstream Source: ErikHellman/Fimbulvetr

- **Repository**: `https://github.com/ErikHellman/Fimbulvetr`
- **Commit**: `6e2b2d46` (v1.0.0)
- **License**: MIT
- **Genre**: Top-down Norse action-adventure (8 regions, 8 dungeons, 310 screens, 47 enemies)
- **Determinism**: Pure headless `src/core/sim/sim.ts` (`Sim`) driven at fixed 60 Hz with quantized `InputFrame` (`mx`/`my` quantized to 1/64) and built-in FNV-1a `sim.hash()` over canonical JSON state. No `Math.random()` or wall-clock calls in `src/core/`.

## Scenarios (Authentic Progression Saves)

1. `d1_rotvaettr` — **Rótvættr** (`d1_r12`, Myrkviðr / Rótarhellir, base save `v1-m2b.json`, boomerang + sword)
2. `d2_lindormr` — **Lindormr** (`d2_r15`, Mýrland / Sökkva Kvern, base save `v1-m3b.json`, bombs + sword)
3. `d3_haugkonungr` — **The Haugbúi King** (`d3_r19`, Haugar / Konungshaugr, base save `v1-m4b.json`, bow + sword)

## Reproducing (on `pro5kvrdma2`)

```bash
cd /tmp/open-tas-ext-batch37/ErikHellman__Fimbulvetr
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH" nice -n 10 \
  ./node_modules/.bin/tsx /tmp/open-tas-ext-batch37-work/ext_js_fimbulvetr/run_all.ts
```

`run_all.ts` runs both `baseline_reactive` and `tas_optimal` (96 parameter evaluations per boss), encodes the exact per-tick `InputFrame` sequence losslessly as RLE runs, and performs a double-run replay verification asserting matching `determinism_hash`, `actions_sha256`, tick count, and clear status.
