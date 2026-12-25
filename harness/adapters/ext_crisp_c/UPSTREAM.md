# ext_crisp_c — abagames/crisp-game-lib-portable

- **Upstream repository:** `https://github.com/abagames/crisp-game-lib-portable`
- **Pinned commit:** `7c318dc87f1f6fb8cc03449613d8fdba73b380e9`
- **License:** MIT
- **Source location reused during build:** `/tmp/open-tas-ext-batch6/crisp-game-lib-portable` (override via `CRISP_SRC_DIR`)
- **Compiler:** `clang -O2 -std=c11` (native binary, zero GUI/audio dependencies)

## Architecture

`headless_driver.c` implements the full `src/lib/machineDependent.h` interface with zero display or audio I/O:
- Replaces `time()` in `src/lib/random.c` via `-Dtime=cglp_fixed_time` so `setRandomSeedWithTime(&gameSeedRandom)` is seeded strictly from `--seed`.
- Intercepts `gameOver()` in each compiled game via `-DgameOver=driver_game_over` to record exact termination frame and score without modifying upstream sources.
- Registers a single game per binary via `addGames()` -> `ADD_GAME_FN()`, bypassing the menu so `initGame()` jumps straight into the selected game.
- Feeds a per-frame deterministic button bitmask tape (`left=0x20, right=0x10, up=0x08, down=0x04, b=0x02, a=0x01`) after pressing `A` once on frame 0 to start from the title screen.
- Streams every `md_drawRect`, `md_drawCharacter`, `md_clearView`, `md_clearScreen`, `md_initView`, and per-frame `(frame, ticks, score, game_over)` into a self-contained FIPS 180-4 SHA-256 digest.

## Compiled Games (6 of 17 bundled `.c` files)

| Game ID | Source | Registration Symbol |
|---|---|---|
| `pinclimb` | `src/games/gamePinClimb.c` | `addGamePinCLimb` |
| `pakupaku` | `src/games/gamePakuPaku.c` | `addGamePakuPaku` |
| `thunder` | `src/games/gameThunder.c` | `addGameThunder` |
| `balltour` | `src/games/gameBallTour.c` | `addGameBallTour` |
| `survivor` | `src/games/gameSurvivor.c` | `addGameSurvivor` |
| `rwheel` | `src/games/gameRWheel.c` | `addGameRWheel` |

## Build & Verify

```bash
./build.sh
python3 run_and_verify.py
python3 ../../../scripts/validate_submission.py
```
