# Upstream Provenance: increpare/PuzzleScript (Batch 3)

- **Repository:** https://github.com/increpare/PuzzleScript
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Read-Only Adapter Reference:** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Batch 3 Runner

- `run_and_verify.mjs`: Reuses `../ext_puzzlescript/adapter.mjs` without modification to run baseline (`[right,down,left,up]x10`) + exact BFS shortest-move solver on 3 additional bundled upstream demo games (excluding Batch 1: `sokoban_basic.txt`, `lunar_lockout.txt` and Batch 2: `mazezam.txt`, `ebony and ivory.txt`, `whaleworld.txt`), double-run SHA-256 verifies all 6 replays, and writes canonical replay JSONs to `submissions/runs/ext_ps_b3_*.json`.

## Re-run

```bash
node harness/adapters/ext_puzzlescript_b3/run_and_verify.mjs
```

## Bundled Games Verified

1. `src/demo/microban.txt` — *Microban* by David Skinner (`level-1-of-10`, level index `1`)
2. `src/demo/blockfaker.txt` — *Block Faker* by Droqen (`level-0`, level index `0`)
3. `src/demo/sokoban_match3.txt` — *Match 3 Block Push* by increpare (`level-0`, level index `0`)
