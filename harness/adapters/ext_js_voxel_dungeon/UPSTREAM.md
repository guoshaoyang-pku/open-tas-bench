# Upstream Provenance: `ext_js_voxel_dungeon`

- **Repository**: `https://github.com/majiayu000/voxel-dungeon`
- **Commit SHA**: `33e26589518b22b8c681613a2fc79ae7cbf47f73` (`33e26589`)
- **Commit Message**: `fix: dispose retired dungeon instance resources (#10)`
- **License**: MIT
- **Language / Engine**: TypeScript + three.js (`^0.185.1`) + Vite (`^8.1.5`) + Vitest (`^4.1.10`)
- **Genre**: First-person 3D voxel roguelike dungeon crawler (endless descent)
- **Batch Screen**: Batch 42 #3 (`PASS_CORE`)
- **Upstream Tests**: 88/88 Vitest tests passed (16 test files) on `pro5kvrdma2` (Node v22.24.0)

## Determinism & Headless Bundling

- Gameplay logic (`World.ts`, `Player.ts`, `Enemy.ts`, `EnemyAI.ts`, `Pickup.ts`, `Projectile.ts`, `enemyTypes.ts`, `DungeonGenerator.ts`, `Pathfinding.ts`, `types.ts`, `Damage.ts`, `Loot.ts`, `Stats.ts`, `Rng.ts`) uses injectable `rng: Rng` seeded with `mulberry32(seed)` with zero `Math.random()`, `performance.now()`, or `Date.now()` leaks.
- `core/voxel_dungeon_core.mjs` (728.3 KB) is bundled verbatim via `rolldown` from upstream `src/game/World.ts` + `three` math/scene primitives, stubbing only the 5 non-gameplay render/audio modules (`DungeonMesh`, `Effects`, `PlayerView`, `Torches`, `Audio`).
- `adapter.mjs` stubs `globalThis.setTimeout` to prevent `Enemy.takeDamage` color-reset timers from keeping Node open.
- Each replay/verification runs in a fresh Node process so `Enemy.ts`'s module-level `nextId` counter always starts at `0` (preserving `EnemyAI` sight-bucket staggering determinism).

## Action Encoding & Objective

- Fixed timestep: `60 Hz` (`dt = 1/60`), budget `7200` ticks (`120 s`).
- Legal keyboard inputs encoded as compact string per tick: `W`/`S`/`A`/`D` (move), `L`/`R` (yaw look via ArrowLeft/ArrowRight), `U`/`N` (pitch look), `F` (melee attack), `X` (dash on rising edge, `Space`).
- Score metric: `composite_score = floor * 1000 + kills * 100 + gold` (`higher_is_better: true`).
- Upstream Voxel Dungeon is endless (no victory screen), so `solved: false`, `is_cleared: false`, `endless_mode: true` are recorded honestly.
