# Upstream: Chrisl252/spiresofazeroth

- **Adapter ID**: `ext_js_spires_of_azeroth`
- **Repository**: https://github.com/Chrisl252/spiresofazeroth
- **Commit SHA**: `422207c9cbad3d9da437fddd757091eb6fba0f8b`
- **License**: MIT (`LICENSE`, Copyright (c) 2026 Chris Lucas & TheWoWDB Contributors)
- **Language / Engine**: Pure ES Module JavaScript (`spiresofazeroth/js/engine/`) + JSON game data (`spiresofazeroth/data/`)
- **Genre**: Roguelike deckbuilder (6-act spire climb, 9 classes, heroic tiers, raids, gear sets, potions, relics)
- **Batch 47 smoke status**: `PASS_WITH_SHIM`

## Determinism Shim Notes

1. `spiresofazeroth/js/engine/rng.js` already provides a pure `mulberry32` PRNG (`makeRng`, `streamFor`).
2. Repository-wide static scans flagged `Math.random` (83) and `Date.now` (20) across UI/audio/character-creation code. Inside `adapter.mjs`, `installDeterminismShim(seedStr)` patches:
   - `Math.random` → seeded `mulberry32` stream (`shim:${seedStr}`)
   - `Date.now` → fixed epoch `1704067200000` (`2024-01-01T00:00:00.000Z`)
3. Each run and double-run replay constructs a fresh `createDataLoader()` instance to prevent mutable cache carryover between runs.
4. During `tas_beam_lookahead_v1` lookahead cloning, the shim PRNG state is saved/restored and `C.run` is cloned (`deck`, `gear`, `spire`, `carry`, `stats`) so speculative turn search never perturbs live execution state.
5. `raid_enter` and `bosschoice` transitions directly enter `combat` screen; both `solver.mjs` and `adapter.mjs:replayRun` handle `run.screen === "combat"` directly.

## Reproducing

Run on Linux/macOS with Node v22+:

```bash
SPIRES_UPSTREAM=/path/to/spiresofazeroth node run_and_verify.mjs
```
