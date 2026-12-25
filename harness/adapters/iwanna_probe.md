# I Wanna / IWBTG Catalog Headless TAS Feasibility Probe

Read-only feasibility evaluation of all **61** repositories in `data/iwanna_catalog.json`.
Generated: `2026-12-25T07:47:51+00:00` | Host probed: `Mac.lan`.

## Host Toolchain Snapshot (`Mac.lan`)

| Tool | Available |
|---|---|
| `python3` | YES |
| `node` | YES |
| `dotnet` | YES |
| `java` | YES |
| `gcc` | YES |
| `g++` | YES |
| `rustc_cargo` | NO |
| `godot` | NO |
| `cmake` | NO |
| `pygame` | NO |

## Catalog Summary

- **Total repos evaluated:** 61
- **Asset risk-free:** 36 | **Asset risk-flagged:** 25
- **By license tier:** `asset_restricted`: 25, `unlicensed`: 21, `permissive`: 10, `copyleft`: 5
- **By runtime tier:** `gml-gui-only`: 27, `godot-headless`: 8, `js-ts-headless`: 5, `native-c-cpp`: 4, `python-headless`: 3, `unity-batchmode`: 3, `dotnet-cli`: 2, `jvm-headless`: 2, `rust-wasm-headless`: 1, `rust-headless`: 1, `reference-tool-gml`: 1, `obs-utility`: 1, `linux-wrapper`: 1, `other-non-headless`: 1, `browser-scratch`: 1

## Top 15 Headless / Scriptable TAS Candidates

| Rank | Repo | Engine / Lang | License | Asset Risk | Score (RT/Lic/TAS/Mnt) | Notes |
|---|---|---|---|---|---|---|
| 1 | `ReloadedK-git/ReloadedKs-Godot-Fangame-Engine` | Godot 4.x (GDScript) | permissive/MIT | clean | **87** (40/25/13/9) | Godot --headless CLI with fixed physics tick; needs godot binary |
| 2 | `horizonzzzz/iwanna-gm8-web-engine` | Rust / WebAssembly | permissive/MIT | clean | **84** (45/25/6/8) | Rust/WASM runtime: strong headless wasmtime/Node potential; needs cargo/rustc |
| 3 | `nugamus/iwbtg-collection` | Rust | permissive/MIT | clean | **83** (42/25/10/6) | Native Rust (bevy/deterministic-simulation); needs cargo/rustc |
| 4 | `patrickgh3/jtool` | GameMaker Studio 1.4 (GML) | permissive/MIT | clean | **81** (32/25/16/8) | GMS 1.4 Windows binary required, but gold-standard TAS/needle physics & .jmap format spec |
| 5 | `vstyler96/iwbte-godot` | Godot 4.7 (GDScript) | copyleft/AGPL-3.0 | clean | **78** (40/18/11/9) | Godot --headless CLI with fixed physics tick; needs godot binary |
| 6 | `TheZero3546/i-wanna-be-the-godot-engine` | Godot 3.x (GDScript) | permissive/MIT | clean | **78** (40/25/6/7) | Godot --headless CLI with fixed physics tick; needs godot binary |
| 7 | `cubeww/imjtool-cpp` | C++ | permissive/MIT | clean | **76** (38/25/6/7) | Native C/C++; gcc/g++ present on host for headless wrapper compilation |
| 8 | `applerzy/iwanna-toolkit` | Python | copyleft/GPL-2.0 | clean | **75** (42/18/6/9) | Python native tooling/helper; python3 present on host |
| 9 | `wymcaT/RufMaker` | C# | permissive/MIT | clean | **74** (30/25/11/8) | .NET/C# tool; dotnet present on host |
| 10 | `omicronrex/aiwana.html` | HTML / JavaScript | unlicensed/NOASSERTION | clean | **69** (40/11/11/7) | JS/TS simulation loop; node present on host for VM/Playwright stubbing |
| 11 | `cubeww/ImJtool` | C# | permissive/MIT | clean | **67** (30/25/6/6) | .NET/C# tool; dotnet present on host |
| 12 | `PGgamer2/IWBTG.ts` | TypeScript / HTML5 | unlicensed/NOASSERTION | clean | **65** (40/11/6/8) | JS/TS simulation loop; node present on host for VM/Playwright stubbing |
| 13 | `curt-gamedev/I-Wanna-Return-0` | Python (Pygame) | unlicensed/NONE | clean | **65** (42/11/6/6) | Python/Pygame: SDL_VIDEODRIVER=dummy headless stepping; needs pygame-ce |
| 14 | `SfumatoCannon/I-wanna-be-the-engine-suku-edition` | C++ | unlicensed/NOASSERTION | clean | **64** (38/11/6/9) | Native C/C++; gcc/g++ present on host for headless wrapper compilation |
| 15 | `Renhoex/Delicious-Spike-Engine` | Godot (GDScript) | unlicensed/NONE | clean | **64** (40/11/6/7) | Godot --headless CLI with fixed physics tick; needs godot binary |

## Full 61-Repo Ranking Table

| Rank | Repo | Lang | Runtime Tier | License | Risk | Score |
|---|---|---|---|---|---|---|
| 1 | `ReloadedK-git/ReloadedKs-Godot-Fangame-Engine` | GDScript | `godot-headless` | permissive/MIT | clean | 87 |
| 2 | `horizonzzzz/iwanna-gm8-web-engine` | Rust | `rust-wasm-headless` | permissive/MIT | clean | 84 |
| 3 | `nugamus/iwbtg-collection` | Rust | `rust-headless` | permissive/MIT | clean | 83 |
| 4 | `patrickgh3/jtool` | Game Maker Language | `reference-tool-gml` | permissive/MIT | clean | 81 |
| 5 | `vstyler96/iwbte-godot` | GDScript | `godot-headless` | copyleft/AGPL-3.0 | clean | 78 |
| 6 | `TheZero3546/i-wanna-be-the-godot-engine` | GDScript | `godot-headless` | permissive/MIT | clean | 78 |
| 7 | `cubeww/imjtool-cpp` | C++ | `native-c-cpp` | permissive/MIT | clean | 76 |
| 8 | `applerzy/iwanna-toolkit` | Python | `python-headless` | copyleft/GPL-2.0 | clean | 75 |
| 9 | `wymcaT/RufMaker` | C# | `dotnet-cli` | permissive/MIT | clean | 74 |
| 10 | `omicronrex/aiwana.html` | HTML | `js-ts-headless` | unlicensed/NOASSERTION | clean | 69 |
| 11 | `cubeww/ImJtool` | C# | `dotnet-cli` | permissive/MIT | clean | 67 |
| 12 | `PGgamer2/IWBTG.ts` | TypeScript | `js-ts-headless` | unlicensed/NOASSERTION | clean | 65 |
| 13 | `curt-gamedev/I-Wanna-Return-0` | Python | `python-headless` | unlicensed/NONE | clean | 65 |
| 14 | `SfumatoCannon/I-wanna-be-the-engine-suku-edition` | C++ | `native-c-cpp` | unlicensed/NOASSERTION | clean | 64 |
| 15 | `Renhoex/Delicious-Spike-Engine` | GDScript | `godot-headless` | unlicensed/NONE | clean | 64 |
| 16 | `Klazen108/IWannaBeTheJavaEngine` | Java | `jvm-headless` | copyleft/LGPL-3.0 | clean | 64 |
| 17 | `DeGezondeRoker/IWBTG-Fangame` | GDScript | `godot-headless` | unlicensed/NONE | clean | 63 |
| 18 | `Charles-Mancuso/Programmer-platformer` | GDScript | `godot-headless` | unlicensed/NONE | clean | 63 |
| 19 | `Nikaple/iw-nikaple-server` | JavaScript | `js-ts-headless` | unlicensed/NONE | clean | 63 |
| 20 | `helladecimal/faux-guy` | GDScript | `godot-headless` | unlicensed/NONE | clean | 63 |
| 21 | `shacha086/I_wanna_learn_godot` | GDScript | `godot-headless` | unlicensed/NONE | clean | 62 |
| 22 | `Jools64/IWBTG-C-Engine` | C | `native-c-cpp` | unlicensed/NONE | clean | 61 |
| 23 | `cubeww/I-Wanna-Be-The-Unity-Engine-Cube-Edition` | C# | `unity-batchmode` | permissive/MIT | clean | 60 |
| 24 | `idigital/IWBTG-HTML5-Port` | JavaScript | `js-ts-headless` | asset_restricted/NONE | FLAG | 55 |
| 25 | `yueminm/IWannaBeTheGuyGameEditor` | Python | `python-headless` | asset_restricted/NONE | FLAG | 55 |
| 26 | `roblabla/IWBTOR` | C++ | `native-c-cpp` | asset_restricted/NONE | FLAG | 54 |
| 27 | `copy/iwbtc` | JavaScript | `js-ts-headless` | asset_restricted/NOASSERTION | FLAG | 53 |
| 28 | `Kampijo/I-Wanna-Be-The-Hero` | Java | `jvm-headless` | asset_restricted/NONE | FLAG | 50 |
| 29 | `Zurai/fangame-death-counter` | Lua | `obs-utility` | permissive/MIT | clean | 49 |
| 30 | `Karasukaigan/unity-i-wanna-maker` | C# | `unity-batchmode` | copyleft/GPL-3.0 | clean | 48 |
| 31 | `happymimimix/IWBTC-Linux` | Unknown | `linux-wrapper` | unlicensed/NONE | clean | 40 |
| 32 | `Nikaple/iwbt-nikaple-engine-doc` | HTML | `other-non-headless` | unlicensed/NONE | clean | 39 |
| 33 | `fuyuuutuly/I-Wanna-Be-The-Unity-Engine-Yuuutu-Edition` | C# | `unity-batchmode` | asset_restricted/MIT | FLAG | 38 |
| 34 | `tijit/very-small-engine` | Game Maker Language | `gml-gui-only` | unlicensed/NONE | clean | 38 |
| 35 | `TheMagicFlute/The-Magic-Flute-Engine` | Game Maker Language | `gml-gui-only` | copyleft/GPL-3.0 | clean | 38 |
| 36 | `nataliexists/scratalie` | Unknown | `browser-scratch` | unlicensed/NOASSERTION | clean | 37 |
| 37 | `KingSlendy/K-R-GMS2-Engine` | Game Maker Language | `gml-gui-only` | unlicensed/NONE | clean | 35 |
| 38 | `iwVerve/Verve-GM82-Engine` | Game Maker Language | `gml-gui-only` | unlicensed/NONE | clean | 34 |
| 39 | `omicronrex/i-wanna-catch-the-clown` | Game Maker Language | `gml-gui-only` | unlicensed/NONE | clean | 33 |
| 40 | `Cheri2/iwbtengine-stella` | Game Maker Language | `gml-gui-only` | unlicensed/NONE | clean | 32 |
| 41 | `KingSlendy/I-Wanna-Be-The-King-Studio-Engine` | Game Maker Language | `gml-gui-only` | unlicensed/NONE | clean | 31 |
| 42 | `RandomFangamer/BetterBlock` | Game Maker Language | `gml-gui-only` | unlicensed/NONE | clean | 31 |
| 43 | `Neos33/I-wanna-hear-Okurimono-Sunday` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 29 |
| 44 | `Algeran-iw/WorldExecute` | Yacc | `gml-gui-only` | asset_restricted/NONE | FLAG | 28 |
| 45 | `princeoflight612/Marenol` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 28 |
| 46 | `omicronrex/renex2-engine` | Game Maker Language | `gml-gui-only` | asset_restricted/NOASSERTION | FLAG | 27 |
| 47 | `Kayinnasaki/IWBTG` | Unknown | `gml-gui-only` | asset_restricted/NONE | FLAG | 26 |
| 48 | `YoYoYoDude/YoYoYo_Engine` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 25 |
| 49 | `KingSlendy/I-Wanna-Start-A-Party` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 25 |
| 50 | `YoYoYoDude/I_Wanna_GMS2_YoYo_Edition` | Yacc | `gml-gui-only` | asset_restricted/NONE | FLAG | 24 |
| 51 | `iwVerve/YoYoYo-Engine-Verve-Edition` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 24 |
| 52 | `cubeww/IWBT-GMS2_3-Engine-YoYoYo-Edition` | Yacc | `gml-gui-only` | asset_restricted/NONE | FLAG | 24 |
| 53 | `Neos33/I-wanna-know-whats-in-my-Desktop` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 24 |
| 54 | `orzephyrous/IWBT-GM8.2-Engine-Zephyr-Edition` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 23 |
| 55 | `mcube-12139/yoyoyo-engine-gms2` | Game Maker Language | `gml-gui-only` | asset_restricted/NOASSERTION | FLAG | 23 |
| 56 | `Nikaple/iwbt-nikaple-engine` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 23 |
| 57 | `JustInk-Soul/I-Wanna-Be-The-Engine-Gamemaker-YoyoyoG-Edition` | Unknown | `gml-gui-only` | asset_restricted/NONE | FLAG | 23 |
| 58 | `Klazen108/IWBTSEngine-YoYoYo-Edition-MPMod` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 23 |
| 59 | `CAWorks-ChrisA/IWBT-Engine-ACG` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 23 |
| 60 | `Klazen108/cubetech` | Game Maker Language | `gml-gui-only` | asset_restricted/NONE | FLAG | 23 |
| 61 | `Koixauy/I-wanna-be-the-engine-daknew-edition` | Unknown | `gml-gui-only` | asset_restricted/NONE | FLAG | 22 |
