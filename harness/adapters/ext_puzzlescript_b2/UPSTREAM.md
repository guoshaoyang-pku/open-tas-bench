# Upstream Provenance: increpare/PuzzleScript (Batch 2)

- **Repository:** https://github.com/increpare/PuzzleScript
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Read-Only Adapter Reference:** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Batch 2 Runner

- `run_and_verify.mjs`: Reuses `../ext_puzzlescript/adapter.mjs` without modification to run baseline (`[right,down,left,up]x10`) + exact BFS shortest-move solver on 3 additional bundled upstream demo games (excluding `sokoban_basic.txt` and `lunar_lockout.txt`), double-run SHA-256 verifies all 6 replays, and writes canonical replay JSONs to `submissions/runs/ext_ps_b2_*.json`.

## Re-run

```bash
node harness/adapters/ext_puzzlescript_b2/run_and_verify.mjs
```

## Bundled Games Verified

1. `src/demo/mazezam.txt` — *MazezaM* by Malcolm Tyrrell (`first-principles`, level index `1`)
2. `src/demo/ebony and ivory.txt` — *Ebony & Ivory* by Guilherme Töws (`level-0`, level index `0`)
3. `src/demo/whaleworld.txt` — *2D Whale World* by increpare (`level-1-of-8`, level index `1`)
