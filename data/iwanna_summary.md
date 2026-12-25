# I Wanna / IWBTG Catalog Summary (`open-tas-bench`)

- **Total verified unique repos**: **61** (all verified live via GitHub REST API, 0 failed)
- **Archived repos**: 2
- **Flagged for potential third-party/copyrighted assets**: 25
- **Catalog file**: `data/iwanna_catalog.json` (JSON-validated with `python3 -m json.tool`)

## Breakdown by License Tier

| License Tier | Count | Share |
| :--- | ---: | ---: |
| `permissive` | 10 | 16.4% |
| `copyleft` | 5 | 8.2% |
| `asset_restricted` | 25 | 41.0% |
| `unlicensed` | 21 | 34.4% |

## Breakdown by Subcategory

| Subcategory | Count |
| :--- | ---: |
| Classic GML / GameMaker Engines | 21 |
| Modern Open-Source Engines & Clones | 18 |
| Editors, Avoidance & TAS Tools | 10 |
| Web / HTML5 / JS / WASM Ports | 6 |
| Open-Source Fangames & Avoidances | 6 |

## Top Picks for Headless TAS Integration

| Repo | Stars | License | Language / Engine | Why It Fits |
| :--- | ---: | :--- | :--- | :--- |
| [patrickgh3/jtool](https://github.com/patrickgh3/jtool) | 47 | `permissive` (MIT) | GameMaker Studio 1.4 (GML) | Reference TAS/needle semantics (frame advance, 100f rewind, decimal halign, save states, `.jmap` spec); MIT. |
| [ReloadedK-git/ReloadedKs-Godot-Fangame-Engine](https://github.com/ReloadedK-git/ReloadedKs-Godot-Fangame-Engine) | 12 | `permissive` (MIT) | Godot 4.x (GDScript) | MIT Godot 4.x IWBTG template — native `--headless` CLI, fixed physics tick, zero copyrighted asset risk. |
| [TheZero3546/i-wanna-be-the-godot-engine](https://github.com/TheZero3546/i-wanna-be-the-godot-engine) | 9 | `permissive` (MIT) | Godot 3.x (GDScript) | MIT Godot 3.x IWBTG framework — clean tile collision layers & headless server export. |
| [vstyler96/iwbte-godot](https://github.com/vstyler96/iwbte-godot) | 10 | `copyleft` (AGPL-3.0) | Godot 4.7 (GDScript) | AGPL-3.0 Godot 4.7 IWBTG engine with moving traps, cherries, enemies, bullet-activated saves. |
| [horizonzzzz/iwanna-gm8-web-engine](https://github.com/horizonzzzz/iwanna-gm8-web-engine) | 1 | `permissive` (MIT) | Rust / WebAssembly | MIT Rust-to-WASM runtime targeting GM8 IWBTG fangames — high upside for fast headless/wasmtime TAS. |
| [cubeww/imjtool-cpp](https://github.com/cubeww/imjtool-cpp) | 5 | `permissive` (MIT) | C++ | MIT native C++ needle/editor tool inspired by Jtool — clean base for ultra-fast C++ headless eval. |
| [copy/iwbtc](https://github.com/copy/iwbtc) | 105 | `asset_restricted` (NOASSERTION) | JavaScript / HTML5 Canvas | Most-starred browser port (105★ JS/Canvas) — trivially scriptable via Playwright, though assets are restricted. |
| [omicronrex/aiwana.html](https://github.com/omicronrex/aiwana.html) | 2 | `unlicensed` (NOASSERTION) | HTML / JavaScript | Ultra-minimal JS/Canvas engine by renexmachina — deterministic frame tick ideal for lightweight unit benchmarks. |
| [Jools64/IWBTG-C-Engine](https://github.com/Jools64/IWBTG-C-Engine) | 3 | `unlicensed` (NONE) | C | Pure native C minimal engine — tiny deterministic loop (check licensing before bundling). |
| [wymcaT/RufMaker](https://github.com/wymcaT/RufMaker) | 2 | `permissive` (MIT) | C# | MIT C# avoidance/boss timeline editor with structured timeline UI — useful for boss-avoidance benchmarks. |

## Asset & Redistribution Notes

- **Safest clean-room choices**: `ReloadedK-git/ReloadedKs-Godot-Fangame-Engine` (MIT), `TheZero3546/i-wanna-be-the-godot-engine` (MIT), `vstyler96/iwbte-godot` (AGPL-3.0), `horizonzzzz/iwanna-gm8-web-engine` (MIT), `cubeww/imjtool-cpp` (MIT), `patrickgh3/jtool` (MIT), and `wymcaT/RufMaker` (MIT).
- **Avoidance & classic fangames flagged `asset_restricted`**: Many GameMaker fangames and browser remakes (`copy/iwbtc`, `Kayinnasaki/IWBTG`, `omicronrex/renex2-engine`, `YoYoYoDude/YoYoYo_Engine`, etc.) contain sprites/SFX derived from IWBTG, Nintendo, or Touhou/music tracks. Treat those as code/physics references or run user-supplied assets only.

## Full Verified Catalog (by Subcategory & Stars)

### Classic GML / GameMaker Engines

| Repo | Stars | License Tier | SPDX | Engine | Archived | Last Push |
| :--- | ---: | :--- | :--- | :--- | :---: | :--- |
| [omicronrex/renex2-engine](https://github.com/omicronrex/renex2-engine) | 36 | `asset_restricted` | `NOASSERTION` | GameMaker 8.2 (GML) | No | 2026-12-05 |
| [Kayinnasaki/IWBTG](https://github.com/Kayinnasaki/IWBTG) | 30 | `asset_restricted` | `NONE` | Multimedia Fusion 2 (original) | No | 2024-08-19 |
| [YoYoYoDude/YoYoYo_Engine](https://github.com/YoYoYoDude/YoYoYo_Engine) | 28 | `asset_restricted` | `NONE` | GameMaker Studio 1.4 (GML) | No | 2022-04-04 |
| [KingSlendy/K-R-GMS2-Engine](https://github.com/KingSlendy/K-R-GMS2-Engine) | 23 | `unlicensed` | `NONE` | GameMaker Studio 2 (GML) | No | 2026-12-12 |
| [YoYoYoDude/I_Wanna_GMS2_YoYo_Edition](https://github.com/YoYoYoDude/I_Wanna_GMS2_YoYo_Edition) | 17 | `asset_restricted` | `NONE` | GameMaker Studio 2 (GML) | No | 2017-03-09 |
| [iwVerve/Verve-GM82-Engine](https://github.com/iwVerve/Verve-GM82-Engine) | 15 | `unlicensed` | `NONE` | GameMaker 8.2 (GML) | No | 2026-12-05 |
| [iwVerve/YoYoYo-Engine-Verve-Edition](https://github.com/iwVerve/YoYoYo-Engine-Verve-Edition) | 10 | `asset_restricted` | `NONE` | GameMaker Studio (GML) | No | 2023-08-04 |
| [cubeww/IWBT-GMS2_3-Engine-YoYoYo-Edition](https://github.com/cubeww/IWBT-GMS2_3-Engine-YoYoYo-Edition) | 9 | `asset_restricted` | `NONE` | GameMaker Studio 2.3 (GML) | No | 2022-09-20 |
| [KingSlendy/I-Wanna-Be-The-King-Studio-Engine](https://github.com/KingSlendy/I-Wanna-Be-The-King-Studio-Engine) | 4 | `unlicensed` | `NONE` | GameMaker Studio (GML) | No | 2021-06-05 |
| [orzephyrous/IWBT-GM8.2-Engine-Zephyr-Edition](https://github.com/orzephyrous/IWBT-GM8.2-Engine-Zephyr-Edition) | 4 | `asset_restricted` | `NONE` | GameMaker 8.2 (GML) | No | 2022-07-27 |
| [RandomFangamer/BetterBlock](https://github.com/RandomFangamer/BetterBlock) | 4 | `unlicensed` | `NONE` | GameMaker Studio (GML) | No | 2023-01-30 |
| [mcube-12139/yoyoyo-engine-gms2](https://github.com/mcube-12139/yoyoyo-engine-gms2) | 3 | `asset_restricted` | `NOASSERTION` | GameMaker Studio 2 (GML) | No | 2021-08-28 |
| [Nikaple/iwbt-nikaple-engine](https://github.com/Nikaple/iwbt-nikaple-engine) | 3 | `asset_restricted` | `NONE` | GameMaker Studio (GML) | No | 2020-02-01 |
| [tijit/very-small-engine](https://github.com/tijit/very-small-engine) | 3 | `unlicensed` | `NONE` | GameMaker (GML) | No | 2026-12-16 |
| [JustInk-Soul/I-Wanna-Be-The-Engine-Gamemaker-YoyoyoG-Edition](https://github.com/JustInk-Soul/I-Wanna-Be-The-Engine-Gamemaker-YoyoyoG-Edition) | 2 | `asset_restricted` | `NONE` | GameMaker Studio 2.3 (GML) | No | 2022-04-11 |
| [Klazen108/IWBTSEngine-YoYoYo-Edition-MPMod](https://github.com/Klazen108/IWBTSEngine-YoYoYo-Edition-MPMod) | 2 | `asset_restricted` | `NONE` | GameMaker Studio (GML) | No | 2016-07-19 |
| [TheMagicFlute/The-Magic-Flute-Engine](https://github.com/TheMagicFlute/The-Magic-Flute-Engine) | 2 | `copyleft` | `GPL-3.0` | GameMaker (GML) | No | 2023-06-30 |
| [CAWorks-ChrisA/IWBT-Engine-ACG](https://github.com/CAWorks-ChrisA/IWBT-Engine-ACG) | 1 | `asset_restricted` | `NONE` | GameMaker Studio (GML) | No | 2016-05-01 |
| [Cheri2/iwbtengine-stella](https://github.com/Cheri2/iwbtengine-stella) | 1 | `unlicensed` | `NONE` | GameMaker Studio (GML) | No | 2025-12-08 |
| [Klazen108/cubetech](https://github.com/Klazen108/cubetech) | 1 | `asset_restricted` | `NONE` | GameMaker Studio (GML) | No | 2017-01-04 |
| [Koixauy/I-wanna-be-the-engine-daknew-edition](https://github.com/Koixauy/I-wanna-be-the-engine-daknew-edition) | 0 | `asset_restricted` | `NONE` | GameMaker 8.0 (GML) | No | 2024-04-07 |

### Editors, Avoidance & TAS Tools

| Repo | Stars | License Tier | SPDX | Engine | Archived | Last Push |
| :--- | ---: | :--- | :--- | :--- | :---: | :--- |
| [patrickgh3/jtool](https://github.com/patrickgh3/jtool) | 47 | `permissive` | `MIT` | GameMaker Studio 1.4 (GML) | No | 2020-06-09 |
| [Nikaple/iwbt-nikaple-engine-doc](https://github.com/Nikaple/iwbt-nikaple-engine-doc) | 7 | `unlicensed` | `NONE` | HTML / Markdown Docs | No | 2020-08-12 |
| [applerzy/iwanna-toolkit](https://github.com/applerzy/iwanna-toolkit) | 5 | `copyleft` | `GPL-2.0` | Python | No | 2026-12-23 |
| [cubeww/imjtool-cpp](https://github.com/cubeww/imjtool-cpp) | 5 | `permissive` | `MIT` | C++ | No | 2022-10-10 |
| [wymcaT/RufMaker](https://github.com/wymcaT/RufMaker) | 2 | `permissive` | `MIT` | C# | No | 2026-12-12 |
| [cubeww/ImJtool](https://github.com/cubeww/ImJtool) | 1 | `permissive` | `MIT` | C# | No | 2022-11-13 |
| [Nikaple/iw-nikaple-server](https://github.com/Nikaple/iw-nikaple-server) | 1 | `unlicensed` | `NONE` | JavaScript (Node.js) | No | 2019-12-05 |
| [happymimimix/IWBTC-Linux](https://github.com/happymimimix/IWBTC-Linux) | 0 | `unlicensed` | `NONE` | Linux Build / TAS Notes | No | 2024-11-26 |
| [yueminm/IWannaBeTheGuyGameEditor](https://github.com/yueminm/IWannaBeTheGuyGameEditor) | 0 | `asset_restricted` | `NONE` | Python (Pygame) | No | 2022-06-07 |
| [Zurai/fangame-death-counter](https://github.com/Zurai/fangame-death-counter) | 0 | `permissive` | `MIT` | Lua (OBS Script) | No | 2026-11-03 |

### Modern Open-Source Engines & Clones

| Repo | Stars | License Tier | SPDX | Engine | Archived | Last Push |
| :--- | ---: | :--- | :--- | :--- | :---: | :--- |
| [ReloadedK-git/ReloadedKs-Godot-Fangame-Engine](https://github.com/ReloadedK-git/ReloadedKs-Godot-Fangame-Engine) | 12 | `permissive` | `MIT` | Godot 4.x (GDScript) | No | 2026-02-02 |
| [Kampijo/I-Wanna-Be-The-Hero](https://github.com/Kampijo/I-Wanna-Be-The-Hero) | 11 | `asset_restricted` | `NONE` | Java (custom engine) | No | 2016-10-31 |
| [vstyler96/iwbte-godot](https://github.com/vstyler96/iwbte-godot) | 10 | `copyleft` | `AGPL-3.0` | Godot 4.7 (GDScript) | No | 2026-09-24 |
| [TheZero3546/i-wanna-be-the-godot-engine](https://github.com/TheZero3546/i-wanna-be-the-godot-engine) | 9 | `permissive` | `MIT` | Godot 3.x (GDScript) | No | 2021-08-11 |
| [SfumatoCannon/I-wanna-be-the-engine-suku-edition](https://github.com/SfumatoCannon/I-wanna-be-the-engine-suku-edition) | 7 | `unlicensed` | `NOASSERTION` | C++ | No | 2026-12-24 |
| [cubeww/I-Wanna-Be-The-Unity-Engine-Cube-Edition](https://github.com/cubeww/I-Wanna-Be-The-Unity-Engine-Cube-Edition) | 6 | `permissive` | `MIT` | Unity (C#) | No | 2020-04-10 |
| [Renhoex/Delicious-Spike-Engine](https://github.com/Renhoex/Delicious-Spike-Engine) | 6 | `unlicensed` | `NONE` | Godot (GDScript) | No | 2023-11-13 |
| [fuyuuutuly/I-Wanna-Be-The-Unity-Engine-Yuuutu-Edition](https://github.com/fuyuuutuly/I-Wanna-Be-The-Unity-Engine-Yuuutu-Edition) | 5 | `asset_restricted` | `MIT` | Unity (C#) | No | 2023-07-25 |
| [roblabla/IWBTOR](https://github.com/roblabla/IWBTOR) | 5 | `asset_restricted` | `NONE` | C++ | No | 2012-07-07 |
| [Jools64/IWBTG-C-Engine](https://github.com/Jools64/IWBTG-C-Engine) | 3 | `unlicensed` | `NONE` | C | No | 2016-06-18 |
| [DeGezondeRoker/IWBTG-Fangame](https://github.com/DeGezondeRoker/IWBTG-Fangame) | 2 | `unlicensed` | `NONE` | Godot 4 (GDScript) | No | 2023-10-03 |
| [Karasukaigan/unity-i-wanna-maker](https://github.com/Karasukaigan/unity-i-wanna-maker) | 2 | `copyleft` | `GPL-3.0` | Unity (C#) | Yes | 2021-08-26 |
| [Charles-Mancuso/Programmer-platformer](https://github.com/Charles-Mancuso/Programmer-platformer) | 1 | `unlicensed` | `NONE` | Godot (GDScript) | No | 2020-05-08 |
| [Klazen108/IWannaBeTheJavaEngine](https://github.com/Klazen108/IWannaBeTheJavaEngine) | 1 | `copyleft` | `LGPL-3.0` | Java | No | 2015-01-25 |
| [curt-gamedev/I-Wanna-Return-0](https://github.com/curt-gamedev/I-Wanna-Return-0) | 0 | `unlicensed` | `NONE` | Python (Pygame) | No | 2026-12-25 |
| [helladecimal/faux-guy](https://github.com/helladecimal/faux-guy) | 0 | `unlicensed` | `NONE` | Godot (GDScript) | No | 2026-05-26 |
| [nugamus/iwbtg-collection](https://github.com/nugamus/iwbtg-collection) | 0 | `permissive` | `MIT` | Rust | No | 2026-12-15 |
| [shacha086/I_wanna_learn_godot](https://github.com/shacha086/I_wanna_learn_godot) | 0 | `unlicensed` | `NONE` | Godot (GDScript) | No | 2025-08-24 |

### Open-Source Fangames & Avoidances

| Repo | Stars | License Tier | SPDX | Engine | Archived | Last Push |
| :--- | ---: | :--- | :--- | :--- | :---: | :--- |
| [KingSlendy/I-Wanna-Start-A-Party](https://github.com/KingSlendy/I-Wanna-Start-A-Party) | 10 | `asset_restricted` | `NONE` | GameMaker Studio (GML) | No | 2025-12-28 |
| [Neos33/I-wanna-know-whats-in-my-Desktop](https://github.com/Neos33/I-wanna-know-whats-in-my-Desktop) | 3 | `asset_restricted` | `NONE` | GameMaker (GML) | No | 2025-09-14 |
| [omicronrex/i-wanna-catch-the-clown](https://github.com/omicronrex/i-wanna-catch-the-clown) | 2 | `unlicensed` | `NONE` | GameMaker (GML) | No | 2026-11-09 |
| [Algeran-iw/WorldExecute](https://github.com/Algeran-iw/WorldExecute) | 1 | `asset_restricted` | `NONE` | GameMaker (GML) | No | 2018-07-01 |
| [Neos33/I-wanna-hear-Okurimono-Sunday](https://github.com/Neos33/I-wanna-hear-Okurimono-Sunday) | 1 | `asset_restricted` | `NONE` | GameMaker (GML) | No | 2024-07-10 |
| [princeoflight612/Marenol](https://github.com/princeoflight612/Marenol) | 1 | `asset_restricted` | `NONE` | GameMaker (GML) | No | 2023-10-18 |

### Web / HTML5 / JS / WASM Ports

| Repo | Stars | License Tier | SPDX | Engine | Archived | Last Push |
| :--- | ---: | :--- | :--- | :--- | :---: | :--- |
| [copy/iwbtc](https://github.com/copy/iwbtc) | 105 | `asset_restricted` | `NOASSERTION` | JavaScript / HTML5 Canvas | Yes | 2018-12-15 |
| [idigital/IWBTG-HTML5-Port](https://github.com/idigital/IWBTG-HTML5-Port) | 4 | `asset_restricted` | `NONE` | JavaScript / HTML5 Canvas | No | 2012-10-07 |
| [omicronrex/aiwana.html](https://github.com/omicronrex/aiwana.html) | 2 | `unlicensed` | `NOASSERTION` | HTML / JavaScript | No | 2024-11-04 |
| [PGgamer2/IWBTG.ts](https://github.com/PGgamer2/IWBTG.ts) | 2 | `unlicensed` | `NOASSERTION` | TypeScript / HTML5 | No | 2026-11-23 |
| [horizonzzzz/iwanna-gm8-web-engine](https://github.com/horizonzzzz/iwanna-gm8-web-engine) | 1 | `permissive` | `MIT` | Rust / WebAssembly | No | 2026-09-11 |
| [nataliexists/scratalie](https://github.com/nataliexists/scratalie) | 0 | `unlicensed` | `NOASSERTION` | Scratch (browser) | No | 2025-04-23 |
