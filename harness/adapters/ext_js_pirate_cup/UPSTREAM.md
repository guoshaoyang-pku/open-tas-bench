# ext_js_pirate_cup

- **Upstream Repository**: https://github.com/mbutler/pirate-cup
- **Commit**: `989fb7bbd40c`
- **License**: MIT
- **Genre**: Seeded racing track graph + card/AI simulation (TypeScript, clean `src/core/` separated from Phaser 4 UI)
- **Headless Bundle**: `core/pirate_cup_core.mjs` (bundled via `esbuild 0.25.2` from `src/core/` + `src/core/track/data/track.json`, zero DOM/Phaser dependencies, pure Node v22 ESM)
- **Level Config**: `pirate_cup_4p_3lap` (4 ships, 3 laps, `player-1` controlled by agent, `player-2..4` controlled deterministically by built-in `chooseComputerAction` AI with `assignPersonalities(seed + ":field", playerIds(4))`)
- **Action Encoding**: Canonical compact string array of `player-1` actions (`SUBMIT:<speed>`, `MOVE:<laneIn|forward|laneOut>`, `FLOG:<0|1>`, `ATTACK:<id>`, `PASS`, `CREW_MOVE:<node>`, `HIJACK:<id>`, `CREW_WAIT`, `CREW_RETIRE`)
- **Baseline Agent**: `baseline_ai_racer` (built-in `Captain.ts` AI with stock `racer` personality for `player-1`)
- **TAS Agent**: `tas_beam_flog` (turn-level beam search with exact `reduce()` + tracked RNG cloning over full speed range `1..maxSpeed`, steering directions, flog-the-rowers boost timing, and combat actions)
- **Determinism**: Double-run verified (`verified_double_run: true`, matching `determinism_hash` and `actions_sha256` across both `seed42` and `seed99`).
