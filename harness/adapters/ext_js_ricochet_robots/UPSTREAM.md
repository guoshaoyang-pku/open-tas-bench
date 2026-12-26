# Upstream Provenance: `ext_js_ricochet_robots`

- **Repository**: `johnnoel/ricochet-robots-solver`
- **URL**: https://github.com/johnnoel/ricochet-robots-solver
- **Commit SHA**: `438189a9c9b1819ecacc1fe7345ec28b99d656a1`
- **License**: MIT (`LICENSE.upstream` / `upstream/LICENSE`)
- **Batch 52 Status**: `PASS_WITH_SHIM`
- **Adapted Files**: `upstream/src/game/{Board,Game,Movement,Solver,State,types}.ts` and `upstream/src/game.json`

## Shims & Determinism

- `flatqueue_shim.mjs`: tiny deterministic binary min-heap implementing the `flatqueue` API (`push`, `pop`, `peek`, `peekValue`, `clear`, `length`) with a monotonic insertion sequence counter for strict FIFO tie-breaking on equal priorities.
- `perf_now_shim.mjs`: replaces `performance-now` with a deterministic zero-returning stub.
- `game_runtime.mjs`: dependency-free ES module port of upstream `src/game/*.ts` using both shims, plus step-by-step replay validation (`replayActions`).
- `solver.mjs`:
  - `baseline_greedy_dfs`: bounded greedy DFS (`maxDepth = 6`, `maxExpansions = 12000`) prioritizing target-robot heuristic reduction.
  - `tas_opt_astar`: exact optimal deterministic A* using `flatqueue_shim.mjs`, wall-aware minimum slide distance heuristic for the target robot (admissible lower bound), `g`-cost relaxation, and pop-time goal test.

## Reproduction

```bash
nice -n 10 node run_and_verify.mjs ./out_runs
```

No RNG, clock, DOM, or external npm dependencies are required at runtime.
