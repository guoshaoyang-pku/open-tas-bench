# ext_js_jev_pacman

- **Upstream repository**: `https://github.com/tetsuya-dev-jp/jev-pacman`
- **Batch**: Batch 39 #3
- **License**: MIT
- **Pinned commit**: `e364d2eed5a1674ad4ed28c48e5c7c104b44296c` (`e364d2ee`)
- **Engine**: Pure deterministic TypeScript Pac-Man engine under `lib/game/` (60 Hz fixed timestep, mulberry32 PRNG for frightened ghost choices, 28x31 classic maze with 240 pellets + 4 power pellets)

## Build (headless, zero GPU)

Compile the pure game engine modules from the upstream checkout with TypeScript:

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH"
nice -n 10 ./node_modules/.bin/tsc --ignoreConfig \
  lib/game/types.ts lib/game/maze.ts lib/game/movement.ts \
  lib/game/pathfinding.ts lib/game/ghosts.ts lib/game/collision.ts \
  lib/game/analysis.ts lib/game/engine.ts \
  --outDir /tmp/open-tas-jev-pacman-build \
  --target ES2022 --module commonjs --strict --skipLibCheck --esModuleInterop
```

## Verify a replay

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH"
nice -n 10 node adapter.mjs --mode verify --file /path/to/ext_js_jev_pacman_tas_s42.json
```

## Run baseline + TAS search

```bash
PATH="/tmp/open-tas-bench-env/node-v22-linux-x64/bin:$PATH"
nice -n 10 node solver.mjs --seeds 42,99 --rand 1500 --beam 1
```
