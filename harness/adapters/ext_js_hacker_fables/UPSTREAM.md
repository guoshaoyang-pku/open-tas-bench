# ext_js_hacker_fables

- Upstream: `sebastiancarlos/hacker-fables-game`
- Commit: `fb845e55`
- License: MIT
- Engine: `dist/cli/index.js` (compiled from `src/**/*.ts` via `npm run build:release` / `tsc -p tsconfig.build.json`)
- Determinism: Owned per-run `ROT.RNG` streams (`src/world/rng.ts`) seeded from explicit `seed`; zero `Math.random` calls when seeded. Replays feed normalized Vim `Key[]` tokens directly into `Game.onKey(...)` with a no-op `Screen` and immediate `sleep`.
- Objective: Descend from Sub-level 1 through `BOSS_DEPTH = 15`, defeat the GIL-less dev preview (Python 3.16), ride the service elevator (`=`) back to Sub-level 1, and exit through the surface hatch (`<`).
- Official score formula (`src/records/score.ts`): `Math.max(0, depth * 1000 + level * 100 + xp * 10 - commands * 1) + (outcome === "won" ? 10000 : 0)`.
- Action vocabulary: Vim key tokens (`h`/`j`/`k`/`l`, `i` chamber shell, `f` target, `<C-v>` visual block volley, `o` swap visual corners, `<CR>` fire, `.` repeat, `,` pickup, `s` + hotkey script execution, `>` descend / auto-travel down, `<` ascend / auto-travel up / surface hatch, `=` service elevator, `y` confirm popup, `<Esc>` cancel, `w` wait).
- Policies:
  - `baseline_bot`: Simple greedy BFS delver (no auto-travel, no shell/script detouring, no visual-block volley, no multi-branch search).
  - `tas_beam_optimizer`: Per-floor beam search over exact replayed `Game` states (`beam_width = 8`, 7 tactical micro-profiles) using `>` auto-travel, script crowd control/healing, shell/script pickup, kiting, and `<C-v>` visual-block room-clearing volleys.
- Double-run verification: Replays the exact recorded `actions` array through two fresh `Game` instances with the same `seed`, checking matching `determinism_hash` and `actions_sha256`.
