# Upstream: battle-slug/ascii-typescript-shooter (`glyph`)

- **Repository**: `https://github.com/battle-slug/ascii-typescript-shooter`
- **Commit**: `02f09878875f7df8619d87a7d9fff31a4c6d5eb6` (`02f09878`)
- **License**: MIT (`LICENSE`)
- **Runtime**: TypeScript 3D ASCII FPS, fixed 60 Hz simulation (`src/core/sim/`), zero runtime dependencies, Node >=22.18 native TS execution.
- **Adapter ID**: `ext_js_ascii_ts_shooter`
- **Level**: `levels/stress-arena.txt` (`32x32` arena, 12 creatures: 6 gunners + 6 spitters, 20 projectile spawners, 10 pickups).

## Determinism & Rules Notes

- Drives `src/core/sim/state.ts` (`createSim`, `stepSim`, `encodeSim`) headlessly with zero game-rule edits.
- Uses legitimate `TickIntent` tuples `[move, strafe, turnBam, fire, use, weapon]` with `toggleImmortal` strictly always `0`.
- `seed` is encoded into `encodeSim` bytes 12–15 and drives lamp flicker (`src/core/sim/lights.ts`), so seeds `42` and `99` yield distinct `determinism_hash` digests while combat physics/AI are fully deterministic across seeds.
- Baseline (`baseline_rifle_stand`): rifle-only (`weapon=1`), exact angular aim, stands while LOS is clear.
- TAS (`tas_combo_bomb_rifle_v1`): multi-kill bomb (`weapon=4`, 4-cell AOE instant-kill), rifle rapid-fire (`weapon=1`), launcher finisher (`weapon=2`), projectile dodging, and initial arena charge (`683` evaluations on `pro5kvrdma2`).
