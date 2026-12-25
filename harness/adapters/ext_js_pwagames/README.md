# ext_js_pwagames

Adapter for **acroca/pwagames** (MIT, commit `7b3120ffc70888f430dd09ef71fd7b7c621d09b0`, TypeScript, zero `Math.random` in all adapted `logic.ts` engines).

## Selected Non-Snake Logic Puzzles (3 of 34)
1. **Light Up (Akari)** (`src/games/lightup/logic.ts`) — bulb placement with orthogonal ray-casting illumination and numbered wall constraints.
2. **Skyscrapers (Towers)** (`src/games/skyscrapers/logic.ts`) — Latin-square height placement with directional visibility clues on all four edges.
3. **Bridges (Hashiwokakero)** (`src/games/bridges/logic.ts`) — planar non-crossing integer bridge graph with island degree and global connectivity constraints.

Strictly excludes any Snake game. All adapted puzzle engines use `src/core/rng.ts` (`mulberry32`) deterministically with zero `Math.random`, zero wall-clock calls, and zero DOM dependencies.

## Curated Levels (9 puzzles: Easy / Medium / Hard per game)
- `lightup_6e_s101`, `lightup_8_s202`, `lightup_10h_s303`
- `skyscrapers_4e_s404`, `skyscrapers_5_s505`, `skyscrapers_6h_s606`
- `bridges_7e_s707`, `bridges_9_s808`, `bridges_11h_s909`

## Action & Scoring
- **Light Up:** `"bulb:r,c"` (toggle/place bulb at row `r`, col `c`).
- **Skyscrapers:** `"set:r,c=h"` (place building height `h` at row `r`, col `c`).
- **Bridges:** `"bridge:a-b=k"` (place `k` in `{1,2}` bridges between island indices `a` and `b`).
- **Score (`higher_is_better: true`):** `1000` when upstream `validate()` passes; otherwise partial constraint satisfaction score in `0..999`.

## Agents
- `baseline_greedy`: deterministic local greedy heuristic without global backtracking or cut-off lookahead.
- `tas_exact_solver`: upstream deductive constraint solver (`solveLogic`) with exact upstream `validate()` verification.

## Usage
```bash
node cli.mjs --repo-path /path/to/pwagames --mode all --out-dir /path/to/runs
node cli.mjs --repo-path /path/to/pwagames --mode verify --verify-files /path/to/runs/ext_js_pwagames_*.json
```
