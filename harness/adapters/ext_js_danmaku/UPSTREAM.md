# Upstream: `aaajiao/Danmaku`

- **Repository:** https://github.com/aaajiao/Danmaku
- **Pinned Commit SHA:** `b875178e749ad289fc1b09343ace8738e2cf83c9` (`b875178e749a`)
- **License:** MIT License (Copyright (c) 2026 aaajiao, verified in `LICENSE`)
- **Local Checkout:** `/tmp/open-tas-ext-danmaku/Danmaku` (unmodified)
- **Campaign Scope (from `src/v4/content/campaign.json`):**
  - 4 stages: `stage-1` (`sentinel`, 4 phases, 18 waves), `stage-2` (`magistrate`, 4 phases, 29 waves), `stage-3` (`chancellor`, 6 phases, 19 waves), `stage-4` (`regent`, 6 phases, 17 waves)
  - 5 bosses: `sentinel`, `warden`, `magistrate`, `chancellor`, `regent`
  - 5 playable characters: `scout` (3 lives, 3 bombs, speed 3.6, focus 1.5), `lance`, `hound`, `spire`, `maw`

## Determinism Contract & Headless Loader

- Uses upstream's own `src/game/run.ts` (`Run`) and `src/v4/content/index.ts` (which validates and injects `campaign.json`) directly in Node.js `v26.3.0` with **zero modifications** to upstream files on disk.
- A minimal `node:module` `registerHooks` shim inside `adapter.mjs`:
  - Resolves extensionless `.ts` imports and `.json` imports.
  - Stubs `three` (only imported by `render/background` during manifest name validation) and static binary assets (`.png`, `.wav`, etc.).
  - Desugars the single TypeScript parameter-property constructor in `src/content/pattern-registry.ts` in memory for Node strip-only TS execution.
- Upstream PRNG: per-run seeded `xorshift128` (`src/core/random.ts`), unsigned shifts, isolated from cosmetic `fx` stream.
- Upstream math guard: no engine-approximated `Math.sin`/`cos`/`atan2` in simulation trees (`src/determinism.test.ts`).
- Fixed tick rate: `60 Hz`.
- Action input per tick: integer `Buttons` bitmask from `src/core/input.ts`:
  - `Left = 1`, `Right = 2`, `Up = 4`, `Down = 8`, `Shot = 16`, `Bomb = 32`, `Slow = 64`, `Start = 128`.
- Canonical seed is `42`; `seed=99` verifies `xorshift128` state-trace divergence.

## Strict Hard Shmup Clear Target

- **Level ID:** `stage1_sentinel_clear_0hit_0death`
- **Configuration:** `stage='stage-1'`, `boss='sentinel'`, `character='scout'`, `difficulty='normal'`
- **Win Condition:** Clear Stage 1 and defeat boss `sentinel` (`outcome === 'cleared'`) with **0 hits/deaths** (`deathCount === 0`) within `max_ticks = 9000` (`150.0s` at `60 Hz`).
- Any run with `outcome !== 'cleared'` or `deathCount > 0` is honestly recorded as `solved: false` with exact `deaths`, `first_death_tick`, `graze`, `final_score`, and `outcome`.
