# Closed-Client / Open-Core Track (`closed_client_open_core`)

This track is **strictly isolated** from the core open-source catalog (`permissive` / `copyleft` / `asset_restricted`). Every repository listed here provides an **open-source modding, bot, server, TAS, or benchmark wrapper**, but requires the user to **bring their own (BYO) legitimately licensed retail client/assets**.

- **Total verified repos:** **13** (**2** Terraria, **8** Minecraft, **3** Don't Starve Together)
- **Combined live GitHub stars:** **45,177**
- **Structured scripted combat scenarios:** **36** (**15** Terraria bosses, **6** Minecraft siege/survival, **5** Minecraft play-as-mob, **10** DST bosses)
- **Source of truth:** `data/closed_client_tier.json` (live-fetched via GitHub REST API on 2026-12-25 UTC)
- **Status:** Isolated staging artifact; ready for the single final merge pass into `site/`, `README.md`, and catalog docs.

## Verified Ecosystem Repositories (13)

### Terraria Ecosystem (2)

| Repo | License (SPDX) | Lang | Stars | Role | Open-Source vs. Proprietary Requirement |
|---|---|---|---|---|---|
| `tModLoader/tModLoader` | `MIT` | C# | 5,899 | Official modding API & engine wrapper | MIT mod loader/API/toolchain; requires retail Terraria (Re-Logic) assets & client. |
| `Pryaxis/TShock` | `GPL-3.0` | C# | 2,931 | Dedicated server & plugin engine | GPL-3.0 server/plugin/REST framework; wraps licensed Terraria server runtime. |

### Minecraft Ecosystem (8)

| Repo | License (SPDX) | Lang | Stars | Role | Open-Source vs. Proprietary Requirement |
|---|---|---|---|---|---|
| `PaperMC/Paper` | `NOASSERTION` (GPL-3.0 + MIT) | Java | 12,912 | High-performance server core | Open patchset/plugin API; Mojang/Microsoft EULA governs server distribution & client. |
| `cabaletta/baritone` | `LGPL-3.0` | Java | 9,431 | Pathfinding & automation core | LGPL-3.0 A* block-world planner; runs inside licensed Minecraft Java client. |
| `PrismarineJS/mineflayer` | `MIT` | JavaScript | 7,883 | Headless bot & protocol API | MIT JS client/physics/inventory API; official MC EULA applies to game instances. |
| `FabricMC/fabric-api` | `Apache-2.0` | Java | 3,246 | Modding hooks & API layer | Apache-2.0 hook library; requires licensed MC Java jar & assets. |
| `MineDojo/MineDojo` | `MIT` | Java | 2,288 | Embodied AI benchmark wrapper | MIT Gym-style suite/wrapper; requires official MC Java runtime (not zero-ROM). |
| `RedLime/SpeedRunIGT` | `MIT` | Java | 125 | Standard speedrun IGT timer | MIT Fabric timing mod (ticks/RTA/IGT); requires licensed MC Java client. |
| `MinecraftTAS/LoTAS` | `GPL-3.0` | Java | 67 | Low-opt TAS mod (1.8.9–1.20.1) | GPL-3.0 tickrate/savestate/RNG tools; requires licensed MC Java client. |
| `MinecraftTAS/TASmod` | `GPL-3.0` | Java | 43 | Frame-exact input playback TAS | GPL-3.0 input recorder/playback mod; requires licensed MC Java client. |

### Don't Starve Together (DST) Ecosystem (3)

| Repo | License (SPDX) | Lang | Stars | Role | Open-Source vs. Proprietary Requirement |
|---|---|---|---|---|---|
| `mathielo/dst-dedicated-server` | `MIT` | Lua | 341 | Dedicated server & mod config (Master + Caves) | MIT Docker/config/Lua templates; requires Klei cluster token & licensed DST runtime. |
| `dstmodders/klei-tools` | `NOASSERTION` | Python | 7 | Klei modding tools mirror | Community mirror for modding licensed DS/DST installations (Klei Entertainment). |
| `dstmodders/docker-dst-mod` | `MIT` | Shell | 4 | Dockerized DST Lua modding env | MIT container setup for building/testing DST Lua mods; requires DST assets in-engine. |

## Hard Multi-Seed Benchmark Suites (`proposed_schema_unverified_in_engine`)

> All seed slots and combat scenarios are **proposed schema placeholders**. **No completion times or world-record numbers are asserted.**

- **Terraria (`terraria-hard-5seed-v1`):** 5 proposed seed slots (`T-S1`–`T-S5`) across Classic/Expert/Master, Small/Medium, Corruption/Crimson; metric `min_frames_or_realtime_seconds` (60 Hz) + `k/5` clear rate.
- **Minecraft (`minecraft-hard-5seed-v1`):** 5 proposed seed slots (`MC-S1`–`MC-S5`) across Plains/Ocean/Forest/Desert/Hard multi-biome profiles; Java/Fabric hash pin; metric `min_igt_ticks` (20 Hz via `SpeedRunIGT`) + `k/5` clear rate.

## Scripted Combat, Siege & Play-as-Mob Scenarios (36 total)

All scenarios specify `fixed_seed_arena + random_seed_variant` and `verified_in_engine: false`.

### Terraria Boss Fights (15) — `min_ticks_60hz_and_0hit`
Eye of Cthulhu, Eater of Worlds, Brain of Cthulhu, Skeletron, Queen Bee, Wall of Flesh, The Twins, The Destroyer, Skeletron Prime, Plantera, Golem, Duke Fishron, **Empress of Light (Daytime — mandatory 0-hit bullet-hell)**, Lunatic Cultist, Moon Lord.

### Minecraft Siege & Survival (6) — `min_igt_ticks_20hz`
Village Raid wave defense, Night Zombie/Skeleton horde siege, Nether Bastion ambush, Warden stealth/kill, Wither duel, Ender Dragon solo.

### Minecraft Play-as-Mob (5) — `objective_score_and_min_ticks_20hz`
Skeleton archer precision sniper, Creeper stealth/detonation timing, Enderman blink-dodge duel, Blaze aerial barrage, Iron Golem vs horde.

### Don't Starve Together Boss Fights (10) — `min_frames_30hz_kiting`
Deerclops, Moose/Goose, Antlion, Bearger, Dragonfly, Bee Queen, Klaus, Toadstool, Ancient Fuelweaver, Celestial Champion *(3 phases)* — focused on kiting frame timing, dodge cancels, and resource/armor caps.

## Integration Notes for Final Merge Pass
- Keep `license_tier: "closed_client_open_core"` distinct from `permissive` / `copyleft` / `asset_restricted`.
- Do **not** pull BYO-license games into zero-ROM `harness/runner.py` CI checks.
