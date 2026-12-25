# Plants vs. Zombies 1 & 2 (PvZ1 / PvZ2) Adapter Specs

Isolated, **proposed-only** benchmark specifications and verified open-source ecosystem catalog for Plants vs. Zombies 1 & 2, paired with a zero-dependency deterministic 5×9 micro-engine (`harness/envs/pvz_micro.py`).

> **Isolation & Status Notice:** Every scenario and community proposition carries `"status": "proposed_schema_unverified_in_engine"` and `"verified_in_engine": false`. **Zero completion times, world-record numbers, or verified flag counts are asserted.** No core catalog files (`data/games.json`, `data/leaderboard.json`, `data/closed_client_tier.json`, `site/index.html`, `harness/runner.py`, `scripts/validate_submission.py`) are modified by this directory.

## Files

| File | Scope | Count |
|---|---|---:|
| `pvz_repos.json` | GitHub REST API-verified open-source PvZ1/PvZ2 engines, ports, decomp, toolkits, TAS/scripting frameworks, and Python clones | 19 repos |
| `pvz1_scenarios.json` | Classic PvZ1 Adventure milestones, Endless, Puzzle, and Mini-Games | 22 scenarios |
| `pvz2_scenarios.json` | Classic PvZ2 Zomboss fights across all 11 worlds, hard levels (BWB Day 16/28/32, MD 32–34), Endless Zones, and Last Stand | 20 scenarios |
| `pvz1_propositions.json` | Real PvZ1 community challenge & optimization propositions (炮流与控场/节奏、禁卡限制、五场地无尽与搭梯、经济/无损/残局/AvZ自动化、冒险与小游戏极限) | 37 propositions |
| `validate_pvz.py` | Schema, count, unique-ID, status, and zero-fabricated-metric validator | — |

## BYO-Asset & Legal Policy

All referenced engines, reimplementations, native ports, and scripting frameworks (e.g., `PvZ-Portable`, `re-plants-vs-zombies`, `AsmVsZombies`, `pvztoolkit`, `Reflourished-Darwin`, `PVZ2RF_NX`) are open-source tooling/runtime code only. Users must supply their own legitimately purchased/obtained game assets (`main.pak`, `properties/`, etc.). This directory contains **zero** links to pirated APKs, ROMs, or copyrighted game assets.

## PvZ1 Community Propositions (`pvz1_propositions.json`)

Structured across five categories:
1. **炮流与控场命题 (`cob_and_timing`)**: 无炮 / 单炮 / 二炮 / 四炮 / 六炮 / 八炮 / 十炮 / 十二炮 / 十六炮 / 十八炮 / 二十四炮 and rhythm families (`ch4`, `ch6`, `ch8`, `P6`/`P5`/`P4`, `S6`/`S4`, `I3`/`C2u`).
2. **禁卡 / 限制命题 (`card_restrictions`)**: 纯白卡 (no upgrade plants), 无瓜/无冰瓜, 无冰, 无灰烬, 无喷, 无南瓜, 零阳光生产.
3. **场地与全阵容命题 (`venue_variants`)**: PE, NE, FE, RE, DE, and 全梯子/搭建 (ladder setup).
4. **经济 / 无损 / 极限残局命题 (`economy_no_loss_endgame`)**: 无损, 低阳光/省阳光, 残局解场, AvZ script-ready automation.
5. **冒险与小游戏极限命题 (`adventure_minigame_limits`)**: 无植物空阵, 全坚果拖延, 冒险模式极速通关.

## Deterministic Micro-Engine

`harness/envs/pvz_micro.py` implements a self-contained stdlib-only 5×9 fixed-timestep simulation with:
- Plants: `sunflower`, `peashooter`, `snow_pea`, `wall_nut`, `cherry_bomb`, `potato_mine`
- Zombies: `normal`, `cone`, `bucket`, `pole_vaulter`, `gargantuar_lite`
- Classic mini-scenarios: `day_wave`, `last_stand`
- Baseline and scripted/search solvers with double-run SHA-256 verification outputting canonical `harness/schema/replay.schema.json` JSONs under `submissions/runs/pvz_*.json`.

## Validation

```bash
python3 harness/adapters/pvz_specs/validate_pvz.py
python3 harness/envs/pvz_micro.py
```
