# Closed-Client / Open-Core Scenario & Multi-Seed Protocol Specs

This directory defines **isolated, proposed-only** scenario and multi-seed benchmark specifications for the `closed_client_open_core` track (`data/closed_client_tier.json`, read-only).

> **Isolation & Status Notice:** Every scenario in this directory carries `"status": "proposed_schema_unverified_in_engine"` and `"verified_in_engine": false`. **No completion times or world-record numbers are asserted.** These specs are strictly excluded from zero-ROM `harness/runner.py` CI checks and must not modify core catalog files (`data/games.json`, `data/leaderboard.json`, `data/closed_client_tier.json`, `site/index.html`, `harness/runner.py`, `scripts/validate_submission.py`).

## Files

| File | Scope | Scenario Count | Tick Rate |
|---|---|---:|---:|
| `terraria_scenarios.json` | Terraria boss fights (SSG vs RSG, 0-death vs all-death) + `terraria-hard-5seed-v1` | 15 | 60 Hz |
| `minecraft_scenarios.json` | Minecraft siege/survival (6) + Play-as-Mob (5) + `minecraft-hard-5seed-v1` | 11 | 20 Hz |
| `dst_scenarios.json` | Don't Starve Together boss fights (incl. Celestial Champion 3-phase) | 10 | 30 Hz |
| `validate_specs.py` | Schema, count, cross-reference, status, and zero-fabricated-record validator | — | — |

## 1. BYO-License Headless / Modded Launch Protocols

All three ecosystems require the runner to supply a **legitimately licensed retail copy** of the game. Only the open-source mod/server/bot/timing wrappers are referenced here.

### Terraria (`tModLoader` / `TShock`)
- **Primary wrapper:** `tModLoader/tModLoader` (MIT) with deterministic tick hooks and optional FastFork-style arena snapshotting.
- **Headless server option:** `Pryaxis/TShock` (GPL-3.0) for server-side characters (SSC), scripted boss spawning, anti-cheat enforcement, and REST telemetry.
- **Launch contract:** Pin exact Terraria + tModLoader version/commit hash; launch with `-server -config <arena.cfg> -seed <seed_string>` (or client-side tModLoader in replay mode) and mount the read-only boss-arena mod before loading world state.

### Minecraft (`Paper` / `Fabric` / `Mineflayer` / `Baritone` / `TASmod` / `SpeedRunIGT`)
- **Server core:** `PaperMC/Paper` (headless high-TPS evaluation for bot tracks) or Fabric dedicated server (`FabricMC/fabric-api`, Apache-2.0) when exact vanilla/TAS mechanics are required.
- **Timing oracle:** `RedLime/SpeedRunIGT` (MIT) running separately from the agent controller to emit authoritative 20 Hz IGT ticks and RTA seconds.
- **Control modes (flagged separately on leaderboards):**
  - *Frame-exact TAS:* `MinecraftTAS/TASmod` (GPL-3.0) / `MinecraftTAS/LoTAS` (GPL-3.0) input tapes.
  - *Headless bot:* `PrismarineJS/mineflayer` (MIT) protocol actions.
  - *Pathfinding-assisted:* `cabaletta/baritone` (LGPL-3.0) — must be labeled `baritone_assisted: true` and never mixed with pure protocol/vision runs.
- **Play-as-Mob alignment:** Canonical 5 scenarios in `data/closed_client_tier.json` cover Skeleton, Creeper, Enderman, Blaze, and Iron Golem. Piglin- and Warden-style playable mob kits are noted as optional future extension archetypes (not counted in the 5 canonical IDs).

### Don't Starve Together (`dst-dedicated-server` / `docker-dst-mod` / `klei-tools`)
- **Primary wrapper:** `mathielo/dst-dedicated-server` (MIT) Dockerized Master + Caves shards with a user-supplied Klei cluster token and licensed DST server assets.
- **Mod build environment:** `dstmodders/docker-dst-mod` (MIT) and `dstmodders/klei-tools` for packaging Lua boss-arena mods and reading animation/state timing metadata.
- **Tick model:** Fixed 30 Hz simulation ticks focused on kiting frame timing, weapon-drop/dodge cancels, and explicit resource/armor caps.

## 2. Seed Locking: SSG vs 5-Seed RSG

- **SSG (`fixed_seed_arena`):** Single locked seed string/integer per scenario for deterministic arena reproduction, boss AI timing verification, and TAS input-tape comparison.
- **5-Seed RSG (`random_seed_variant` / held-out suite):**
  - `terraria-hard-5seed-v1`: 5 proposed slots (`T-S1`–`T-S5`) spanning Classic/Expert/Master, Small/Medium, Corruption/Crimson.
  - `minecraft-hard-5seed-v1`: 5 proposed slots (`MC-S1`–`MC-S5`) spanning Plains, Ocean, Forest, Desert, and Hard multi-biome profiles.
  - **Aggregation:** Report strict `clear_rate (k/5)` alongside geometric mean (and median for Minecraft IGT) over cleared seeds; failed or timed-out seeds receive max-budget penalty so single-seed cherry-picking cannot inflate rank.
  - **Terraria death tracks:** Always report `0-death` (no-death / 0-hit where required, mandatory for Daytime Empress of Light) separately from `all-death`.

## 3. Anti-Cheat & Determinism Flags

Every valid submission harness run must record:
- Exact game version, wrapper/mod commit SHA (40-char git SHA where applicable), runtime version (e.g., Java/dotnet/Lua), and SHA-256 hashes of every loaded mod/plugin jar/dll/lua bundle.
- Disabled external item injection, world editors, unapproved teleport/god-mode mods, and RNG manipulation (except when explicitly tagged in the `LoTAS` / RNG-seeded subtrack).
- Strict process separation between the **agent controller** and the **scoring/timing oracle** (`SpeedRunIGT`, TShock SSC telemetry, or DST server-side Lua evaluator).
- Double-run replay determinism verification producing matching `determinism_hash` (`sha256:<64 hex>`) on fixed-seed arenas.

## 4. Input-Script Replay Format

Completed verified runs map onto the canonical `harness/schema/replay.schema.json` contract (`schema_version: "1.0"`), placing closed-client metadata under `extra`:

```json
{
  "schema_version": "1.0",
  "game_id": "terraria_empress_of_light_daytime",
  "commit_sha": "<40-char-mod-or-wrapper-sha>",
  "level_id": "empress_of_light_daytime",
  "rng_seed": "2.2.1.<LOCKED_ARENA_SEED>",
  "tick_rate_hz": 60,
  "actions": [{"tick": 0, "inputs": ["move_right"], "aim": [0, 0]}],
  "final_score": 0,
  "frames_or_moves": 0,
  "metric_label": "min_ticks_60hz_and_0hit",
  "higher_is_better": false,
  "determinism_hash": "sha256:0000000000000000000000000000000000000000000000000000000000000000",
  "agent_id": "<agent-id>",
  "verified_at": "YYYY-MM-DD",
  "verified_double_run": false,
  "extra": {
    "license_tier": "closed_client_open_core",
    "status": "proposed_schema_unverified_in_engine",
    "seed_mode": "ssg_fixed_seed_arena",
    "death_mode": "zero_death",
    "engine_version": "<pinned-version>",
    "mod_hashes": {},
    "assist_flags": {
      "baritone_assisted": false,
      "rng_manip": false,
      "savestates_used": false
    }
  }
}
```

## Validation

```bash
python3 harness/adapters/closed_client_specs/validate_specs.py
```
