# ehgzao/DungeonScoundrel (`ext_js_dungeonscoundrel`)

- **Upstream**: https://github.com/ehgzao/DungeonScoundrel
- **License**: MIT
- **Pinned commit**: `ea1642b5b0e094d887abc5e5508c24969ca23cc0` (`ea1642b5b0e0`)
- **Version**: `1.8.3`
- **Local source reuse**: `/tmp/open-tas-ext-batch17/DungeonScoundrel` (unmodified)
- **Runtime**: Node.js ESM (`v26.3.0`), importing upstream ES modules directly with `?v=1.8.3` to avoid split-brain `game-state.js` instances (matching upstream `tests/unit.mjs`).
- **RNG & Determinism**: Uses upstream `seedRunRng(seed)` and `runRand()` LCG (`imul(s, 1664525) + 1013904223 >>> 0`). Wall-clock `Date.now()` is not used in simulation or scoring; elapsed seconds are modeled deterministically from action count.

## Task & Strict Hard Target (`classic-hard-clear-v1`)
Classic **Hard** mode dungeon run (`difficulty: 'hard'`, 20/20 starting HP, weapon durability 1, 50-card deck via upstream `createDeck()`: 26 monsters, 9 weapons, 9 potions, 6 special cards, plus minibosses at rooms 15/25 with 20/28 HP and Final Boss *The Dungeon Lord* with 40 HP).

A run is marked `solved: true` **only** if all strict thresholds hold simultaneously:
1. Full victory (`final_boss_defeated === true` and `final_hp > 0`)
2. High HP finish (`final_hp >= 10`, at least half starting max HP)
3. High score (`final_score >= 3000` under Hard `2.5x` multiplier)
4. Deep run (`rooms_cleared >= 12`)

Otherwise the replay records `solved: false` along with honest death/loss telemetry (`end_reason`, `slain_by`, `rooms_cleared`, `monsters_slain`, `final_hp`, `deck_remaining`).

## Policies
- **`baseline_noop`**: Naive index-0 click policy (no avoid, no weapon/potion ordering, no special card prioritization).
- **`tactical_scoundrel`**: Lightweight scripted tactical card policy (avoids lethal/unarmed rooms when legal, prioritizes survival/buff specials, equips strongest weapon upgrade before fighting, uses potions strategically within the 1/room limit, obliterates the highest-value monster).

## Verify
```bash
python3 harness/adapters/ext_js_dungeonscoundrel/run_and_verify.py
python3 scripts/validate_submission.py
```
