# Upstream Provenance: `sean-foley/pacman`

- **Repository**: https://github.com/sean-foley/pacman
- **Commit**: `e8ec9b8e4892f3d881cbc10464f921571ed0c034` (`e8ec9b8e4892`)
- **License**: MIT (copied verbatim to `UPSTREAM_LICENSE`)
- **Batch**: Batch 66 `PASS_CORE`
- **Engine**: Pure-Python arcade Pac-Man simulation under `src/pacman/core/` (zero `pygame` dependency; 28×31 maze with horizontal tunnel wrap, 4 ghosts with Scatter/Chase/Frightened/Elroy rules, bonus fruit, 3 starting lives, extra life at 10,000 points).

## Adapter Notes

- Simulation runs at **60 Hz** (`dt = 1/60`) via unmodified `pacman.core.game.GameState`.
- Agent decisions are sampled every **4 physics frames** (`15.0 Hz` action stream), encoded as `"U"`, `"D"`, `"L"`, `"R"`, or `"N"` (no input change / death freeze).
- Eight deterministic `(level_id, level, rng_seed)` scenarios: Levels 1–2 (2 seeds each) and Levels 3–6 (1 seed each).
- Agents:
  - `baseline`: Greedy BFS nearest-pellet agent with minimal adjacent-tile (distance ≤ 1) ghost avoidance.
  - `tas_solver`: Threat-field BFS & escape-corridor solver with active-ghost danger margins, frightened-ghost chasing, strategic energizer/fruit pursuit, and dead-end avoidance.
- Every emitted replay JSON is **double-run verified** from a fresh `GameState(level=level)` seeded with `rng_seed`, confirming exact equality of `final_score`, `solved`, `dots_left`, `lives_remaining`, and `determinism_hash`.
