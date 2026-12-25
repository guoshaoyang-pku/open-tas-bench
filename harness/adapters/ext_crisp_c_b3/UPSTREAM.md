# ext_crisp_c_b3 — abagames/crisp-game-lib-portable (batch 3)

- **Upstream repository:** `https://github.com/abagames/crisp-game-lib-portable`
- **Pinned commit:** `7c318dc87f1f6fb8cc03449613d8fdba73b380e9`
- **License:** MIT
- **Source location reused during build:** `/tmp/open-tas-ext-batch6/crisp-game-lib-portable` (override via `CRISP_SRC_DIR`)
- **Driver reused read-only:** `../ext_crisp_c/headless_driver.c`
- **Compiler:** `clang -O2 -std=c11` (native binary, zero GUI/audio dependencies)

## Selection Rule

All `.c` files in `src/games/` excluding the 6 games already built in `ext_crisp_c` (`gamePinClimb.c`, `gamePakuPaku.c`, `gameThunder.c`, `gameBallTour.c`, `gameSurvivor.c`, `gameRWheel.c`), sorted alphabetically, taking slice `[6:]` (the final 5 files).

## Compiled Games (5 of 17 bundled `.c` files)

| Game ID | Source | Registration Symbol | Notes |
|---|---|---|---|
| `intow` | `src/games/gameInTow.c` | `addGameInTow` | `[Tap] Multiple jumps` |
| `ladderdrop` | `src/games/gameLadderDrop.c` | `addGameLadderDrop` | `[Tap] Drop` |
| `reflector` | `src/games/gameReflector.c` | `addGameReflector` | `[Tap] Turn / [Hold] Enforce reflector` |
| `timbertest` | `src/games/gameTimberTest.c` | `addGameTimberTest` | `[Tap] Cut a log` |
| `template` | `src/games/game_Template.c` | `addGame_Template` | Upstream blank starter template (empty `update()`, no RNG or `gameOver()`) |

## Build & Verify

```bash
chmod +x build.sh run_and_verify.py
./build.sh
python3 run_and_verify.py
python3 ../../../scripts/validate_submission.py
```
