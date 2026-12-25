# Upstream Provenance: increpare/PuzzleScript

- **Repository:** https://github.com/increpare/PuzzleScript
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Smoke Verification:** 900/900 upstream tests in 5.94s (see `harness/adapters/external_smoke_batch2.md`)

## Adapter Details

- `adapter.mjs`: Minimal headless deterministic Node.js wrapper loading the 17 upstream browser JS source files via `vm.runInThisContext` (matching `src/tests/run_tests_node.js`), stubbing DOM/audio, and exposing:
  - `compileGame(gameSource, levelIndex, seed)`
  - `stepEngine(dir)` (`0=up, 1=left, 2=down, 3=right, 4=action`) with automatic `againing` resolution
  - `backupState()` / `restoreState()` using exact `Int32Array(level.objects)` snapshots
  - `isLevelWon()` via upstream `checkWin`
  - `runReplay(...)` with SHA-256 trajectory hashing
  - `solveBFS(...)` exact shortest-move BFS solver
- `run_and_verify.mjs`: Runs baseline + BFS optimal move solver on 2 bundled upstream demo games, performs double-run SHA-256 determinism verification, and writes canonical replay JSONs under `submissions/runs/ext_puzzlescript_*.json`.

## Re-run

```bash
node harness/adapters/ext_puzzlescript/run_and_verify.mjs
```

## Bundled Games Verified

1. `src/demo/sokoban_basic.txt` — *Simple Block Pushing Game* (`level-0`)
2. `src/demo/lunar_lockout.txt` — *Lunar Lockout* (`challenge-4`, level index `1`)
