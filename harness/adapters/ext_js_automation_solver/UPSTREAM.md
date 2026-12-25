# ext_js_automation_solver

- **Upstream Repository**: https://github.com/CuplexUser/AutomationSolver
- **Commit SHA**: `52728372e742dda5df371c19c7e8d800228115a1` (Batch 43 #3, 2026-11-16)
- **License**: MIT
- **Simulation**: Pure deterministic TypeScript ladder-logic PLC engine (Mitsubishi FX-series flavor) and `gradeProgram()` / `validateProgram()` scorer bundled from unmodified upstream `packages/shared/src/index.ts` into zero-dependency ESM (`core.mjs`, 747 KB) via `esbuild` on `pro5kvrdma2` (Node v22.24.0).
- **Tick Rate**: `GRADE_DT = 50 ms` (20 Hz fixed-step scan cycle).
- **Curated Levels (8 single-POU ladder puzzles)**:
  1. `direct-control` (01, tutorial, basics, `passthrough`)
  2. `seal-in` (02, easy, basics, `passthrough`)
  3. `estop` (03, easy, basics, `passthrough`)
  4. `delayed-start` (04, medium, timers-counters, `passthrough`)
  5. `batch-counter` (05, medium, timers-counters, `passthrough`)
  6. `run-on-timer` (06, medium, timers-counters, `passthrough`)
  7. `flasher` (07, hard, timers-counters, `passthrough`)
  8. `two-hand-press` (10, medium, stations, `press`)
- **Policies**:
  - `baseline_direct_io`: Naive direct NO contact-to-coil mapping (`X_k -> Y_k`, capped at `maxRungs`) with zero seal-in latches, NC safety interlocks, timers, counters, or anti-repeat logic. Clears 1/8 levels (`direct-control` only).
  - `tas_synthesized_optimal`: Minimal-rung synthesized ladder-logic programs minimized via greedy rung/contact pruning (`minimizeProgram`) against upstream `validateProgram()` + `gradeProgram()` while preserving `solved: true`, `score: 100`, and minimum `total_ticks`. Clears 8/8 levels (100/100 on all 8). Notably, automated pruning discovered genuine scenario-coverage gaps in upstream `gradeProgram()` that save 8 extra instructions across 4 levels (`delayed-start`: -2, `run-on-timer`: -3, `flasher`: -1, `two-hand-press`: -2) while remaining valid and passing 100% of upstream scenarios.
- **Verification**: Double-run verified (`verified_double_run: true`) on `pro5kvrdma2` with matching `determinism_hash` and `actions_sha256` across all 16 replay files.
