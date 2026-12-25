# Upstream Provenance: increpare/PuzzleScript (Batch 4)

- **Repository:** https://github.com/increpare/PuzzleScript
- **License:** MIT
- **Pinned Commit SHA:** `8abf7da0ba8a5d183751933387fb23f2be890999`
- **Local Checkout:** `/tmp/open-tas-ext-batch2/PuzzleScript`
- **Read-Only Adapter Reference:** `harness/adapters/ext_puzzlescript/adapter.mjs`

## Batch 4 Runner

- `run_and_verify.mjs`: Reuses `../ext_puzzlescript/adapter.mjs` without modification to run baseline (`[right,down,left,up]x10`) + exact BFS shortest-move solver on 3 additional bundled upstream demo games (excluding Batch 1: `sokoban_basic.txt`, `lunar_lockout.txt`; Batch 2: `mazezam.txt`, `ebony and ivory.txt`, `whaleworld.txt`; and Batch 3: `microban.txt`, `blockfaker.txt`, `sokoban_match3.txt`), double-run SHA-256 verifies all 6 replays, and writes canonical replay JSONs to `submissions/runs/ext_ps_b4_*.json`.

## Re-run

```bash
node harness/adapters/ext_puzzlescript_b4/run_and_verify.mjs
```

## Bundled Games Verified

1. `src/demo/sokoban_sticky.txt` — *Sticky Blocks* by increpare (`level-0`, level index `0`)
2. `src/demo/modality.txt` — *Modality* by Sean Barrett (`level-1`, level index `1`)
3. `src/demo/lovendpieces.txt` — *Love and Pieces* by lexaloffle (`level-1`, level index `1`)
