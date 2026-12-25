# Upstream Provenance: increpare/PuzzleScript (Batch 5)

- **Repository:** https://github.com/increpare/PuzzleScript
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Read-Only Adapter Reference:** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Batch 5 Runner

- `run_and_verify.mjs`: Reuses `../ext_puzzlescript/adapter.mjs` without modification to run baseline (`[right,down,left,up]x10`) + exact BFS shortest-move solver on 3 additional bundled upstream demo games (excluding Batch 1: `sokoban_basic.txt`, `lunar_lockout.txt`; Batch 2: `mazezam.txt`, `ebony and ivory.txt`, `whaleworld.txt`; Batch 3: `microban.txt`, `blockfaker.txt`, `sokoban_match3.txt`; and Batch 4: `sokoban_sticky.txt`, `modality.txt`, `lovendpieces.txt`), double-run SHA-256 verifies all 6 replays, and writes canonical replay JSONs to `submissions/runs/ext_ps_b5_*.json`.

## Re-run

```bash
node harness/adapters/ext_puzzlescript_b5/run_and_verify.mjs
```

## Bundled Games Verified

1. `src/demo/midas.txt` — *Midas* by wanderlands (`level-2`, level index `2`)
2. `src/demo/icecrates.txt` — *IceCrates* by Tyler Glaiel (`level-5`, level index `5`)
3. `src/demo/octat.txt` — *Octat* by increpare (`level-5`, level index `5`)
