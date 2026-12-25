# ext_crisp_c_b2 — abagames/crisp-game-lib-portable (Batch 2)

- **Upstream repository:** `https://github.com/abagames/crisp-game-lib-portable`
- **Pinned commit:** `7c318dc87f1f6fb8cc03449613d8fdba73b380e9`
- **License:** MIT
- **Source location reused during build:** `/tmp/open-tas-ext-batch6/crisp-game-lib-portable` (override via `CRISP_SRC_DIR`)
- **Headless driver reused read-only:** `harness/adapters/ext_crisp_c/headless_driver.c` (override via `CRISP_DRIVER_SRC`)
- **Compiler:** `clang -O2 -std=c11` (native binary, zero GUI/audio dependencies)

## Architecture

Batch 2 compiles the first 6 remaining `.c` game files (sorted alphabetically) from `src/games/` after excluding the 6 already built in `ext_crisp_c` (`pinclimb`, `pakupaku`, `thunder`, `balltour`, `survivor`, `rwheel`). It reuses `../ext_crisp_c/headless_driver.c` read-only without copying or modifying it:
- Replaces `time()` in `src/lib/random.c` via `-Dtime=cglp_fixed_time` so `setRandomSeedWithTime(&gameSeedRandom)` is seeded strictly from `--seed`.
- Intercepts `gameOver()` in each compiled game via `-DgameOver=driver_game_over` to record exact termination frame and score without modifying upstream sources.
- Registers a single game per binary via `addGames()` -> `ADD_GAME_FN()`, bypassing the menu so `initGame()` jumps straight into the selected game.
- Feeds a per-frame deterministic button bitmask tape (`left=0x20, right=0x10, up=0x08, down=0x04, b=0x02, a=0x01`) after pressing `A` once on frame 0 to start from the title screen.
- Streams every `md_drawRect`, `md_drawCharacter`, `md_clearView`, `md_clearScreen`, `md_initView`, and per-frame `(frame, ticks, score, game_over)` into a self-contained FIPS 180-4 SHA-256 digest.

## Compiled Games (Batch 2: `[0:6]` of remaining 11 `.c` files)

| Game ID | Source | Registration Symbol |
|---|---|---|
| `castn` | `src/games/gameCastN.c` | `addGameCastN` |
| `colorroll` | `src/games/gameColorRoll.c` | `addGameColorRoll` |
| `fracave` | `src/games/gameFracave.c` | `addGameFracave` |
| `froooog` | `src/games/gameFroooog.c` | `addGameFroooog` |
| `grapplingh` | `src/games/gameGrapplingH.c` | `addGameGrapplingH` |
| `hexmin` | `src/games/gameHexmin.c` | `addGameHexmin` |

## Build & Verify

```bash
./build.sh
python3 run_and_verify.py
python3 ../../../scripts/validate_submission.py
```
