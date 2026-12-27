#!/usr/bin/env python3
"""按主玩法统计目录、榜单环境、关卡和本地回放。仅依赖 Python 标准库。

python3 -B scripts/game_categories.py --csv /path/to/environments.csv  # 从原始清单生成
python3 -B scripts/game_categories.py                                 # 用内嵌快照离线重建
python3 -B scripts/game_categories.py --check                         # 只读校验

首轮分类来自 Wave 76。目录按 repo 单独编目，环境按实际操作与目标修订。
遇到新的 game_id 或 repo 必须明确归类，不以模糊名称匹配或默认类别兜底。
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

if __package__:
    from .build_site import is_cleared
else:
    from build_site import is_cleared

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data/game_categories.json"
HEADER = ["Wave 76 主玩法", "game_id", "关卡 ID 数", "榜单记录数", "站点标为达标",
          "专属示意样例数", "跳到其他示例的记录数", "线上原生完整回放数"]
WAVE76_SHA256 = "497547c829fb65025f9d342621ee0d1a0a9aab591f812e5635dadf353302e57e"

# 每个环境只按一个主玩法计数。介绍说明操作、目标和常见的优化方向。
CATEGORIES = {
    "adventure": ("地牢、冒险与角色成长", "探索楼层、击败敌人并管理生命、装备和技能。常见目标是用更少回合走得更远，或保留更多资源击败首领。"),
    "strategy": ("塔防、策略与模拟", "安排防线、出兵时机、生产链或模拟系统的初始状态。在有限时间和资源下守住目标、攻下据点或提高产量。"),
    "shooter": ("射击、弹幕与生存", "瞄准敌人、躲避弹幕或在围攻中生存。比较击杀数、无伤波次、存活时间或首领战用时。"),
    "platform": ("平台跳跃与跑酷", "利用起跳、冲刺、钩锁或重力变化穿越障碍。路线和逐帧输入决定能否零死亡抵达终点。"),
    "tiles": ("方块、合并与消除", "安排落块、滑动合并数字或触发连锁消除。优化消行速度、最高方块、连击和长期得分。"),
    "tabletop": ("桌游、纸牌与骰子", "在给定牌序、骰点、资源或隐藏信息下选择行动，例如整理纸牌、协作出牌或推断舰船位置。"),
    "board": ("棋类对弈", "轮流落子、移动棋子或在局面中选招。目标包括取胜、获得子力优势和解出指定战术题。"),
    "physics": ("物理、弹球与体育", "控制力度、角度、推力或击球时机，利用碰撞与惯性完成落地、对接、进球或弹球得分。"),
    "spatial": ("空间解谜与推箱", "通过推箱、滑块、布置障碍或规划路径改变空间布局。比较抵达目标所需的移动、推动或操作次数。"),
    "racing": ("竞速与驾驶", "选择行驶路线，控制转向、油门、漂移或起跑时机。比较赛段时间、圈速、名次或特技得分。"),
    "rhythm": ("节奏与音游", "按照谱面或节拍窗口安排按键、输入和连击。优化命中精度、完美判定、连击数与总分。"),
    "arcade": ("街机与反应", "在短时间内连续接球、过障碍、收集物品或躲避追击。以过关、存活和高分为常见目标，也收录混合街机合集。"),
    "logic": ("逻辑、数字与文字", "根据线索推断数字、图案、单词或逻辑关系。常见任务是满足全部约束，并减少猜测、搜索节点或操作次数。"),
}

# game_id -> (修订后主玩法, 判定依据)。优先看该环境的操作和计分目标。
REVISIONS = {
    "ext_js_asteroid_fleet": ("strategy", "目录标为采矿与经济模拟，榜单按舰队交付的矿石价值计分。"),
    "ext_js_time_loan": ("shooter", "目录标为时间减速弹幕游戏，六层首领挑战记录命中、受伤和死亡次数。"),
    "ext_js_neon_roads": ("racing", "目录标为隧道计时赛，驾驶飞船控制转向、油门和跳跃，按赛道用时排名。"),
    "ext_js_twang": ("rhythm", "目录标为物理节奏街机，榜单记录跟拍次数、连击与同步触发。"),
    "ext_js_prism": ("physics", "目录和适配器表明输入是有限墨量的彩色笔画，靠物理模拟产生通关轨迹。"),
    "ext_py_hakoiri": ("spatial", "华容道滑块题，按移到目标所需的单格滑动次数排名。"),
    "ext_c_libroguelike": ("spatial", "实际任务是在生成的迷宫中求最短路，按导航步数计分。"),
    "ext_learn_to_code_cat": ("spatial", "在格子上放置路障引导猫抵达目标坐标，核心是路径规划。"),
    "ext-ps-hard-v8-wordgame": ("logic", "上游关卡为 Multi-word Dictionary Game，核心规则是拼出字典中的单词。"),
}

# Wave 76 之后新增的明确归类环境（保留 Wave 76 冻结快照不变）。
POST_WAVE76_ENVS = {
    "ext_py_checkers_sherif": ("board", "Wave 77 新增 MIT Python 国际跳棋（8 残局/开局 × baseline/solver，16 条双跑校验轨迹）。"),
}

# 目录包含游戏、引擎、工具和多玩法合集。按 genre、optimization_objective 和
# 实际应用场景选择代表玩法。用完整 repo 保证重排目录不影响结果。
CATALOG_REPOS = {
    "adventure": """
        00-evan/shattered-pixel-dungeon BrogueCE/BrogueCE clear-code-projects/Zelda
        cleverraven/cataclysm-dda crawl/crawl endless-sky/endless-sky ErikHellman/Fimbulvetr
        flareteam/flare-engine flareteam/flare-game gdquest-demos/godot-open-rpg masabinhok/lettermancer
        naev/naev NetHack/NetHack OpenMW/openmw patronus-ai/tuxemon-speedrun
        statico/godot-roguelike-example tomasz-grzeskowiak/witch-and-whiskers Tuxemon/tuxemon
        UBayouski/Grimsheet veloren/veloren zenorogue/hyperrogue
    """.split(),
    "strategy": """
        Anuken/Mindustry beyond-all-reason/Beyond-All-Reason beyond-all-reason/RecoilEngine
        clear-code-projects/PyDew CorsixTH/CorsixTH deadronos/asteroid-fleet freeciv/freeciv
        FreeCol/freecol freeorion/freeorion kusum-bhattarai/Clash-Royale-Clone lincity-ng/lincity-ng
        luanti-org/luanti mdkess/claude-game OpenHV/OpenHV OpenRA/OpenRA OpenRCT2/OpenRCT2
        OpenTTD/OpenTTD petsto/towerclaudefence screeps/engine screeps/screeps simonw/battledrones
        simutrans/simutrans tobspr-games/shapez.io Warzone2100/warzone2100 wesnoth/wesnoth
        widelands/widelands wildfiregames/0ad yairm210/Unciv ZeroK-RTS/Zero-K
    """.split(),
    "shooter": """
        12D229D/cosmic-starlight-shmup a327ex/BYTEPATH a327ex/SNKRX aaajiao/Danmaku
        Algeran-iw/WorldExecute andymai/ecsia assaultcube/ac atomic14/harmless
        battle-slug/ascii-typescript-shooter Borealiscodes/Mitakihara-Labyrinth-Arcade
        bridge-mind/claude-opus-5.5-zombies-game BZFlag-Dev/bzflag dmcinnes/HTML5-Asteroids
        fishfolk/jumpy forbiddenlink/briarwake godfryd/noiz2sa hayato-kishikawa/3d-shooting-game
        hedgewars/hw JohannesRabauer/time-loan js13kGames/radius-raid leomeloxp/shmup liblast/liblast
        lutris/rRootage M-HT/torus_trooper Mansour-ElCheikh/StarDefender-Alpha manursutil/space-invaders
        midzer/chromium-bsu Neos33/I-wanna-hear-Okurimono-Sunday oensed/webmaku okamyuji/space-invaders
        OMerkel/pebble_blaster opensoldat/opensoldat opentyrian/opentyrian
        phaethix/polished-arcade-shooter phoboslab/q1k3 phoboslab/underrun princeoflight612/Marenol
        qn5530/phoenix-infinity selenebun/bullethell soham2008xyz/cs2-clone StrykerKKD/SpaceInvaders
        Sunwood-ai-labs/jev-flight-combat taisei-project/taisei thetawavegame/thetawave
        viewizard/astromenace vihithr/JSIdleShmup wymcaT/RufMaker yagizkoryurek/Vampire_Survivors-clone
        ZoliQua/Space-Invaders-Game
    """.split(),
    "platform": """
        acmepjz/meandmyshadow alemart/opensurge applerzy/iwanna-toolkit BadCodesGG/pixel-forge
        brennengreen/rabbit-hole CAWorks-ChrisA/IWBT-Engine-ACG Charles-Mancuso/Programmer-platformer
        Cheri2/iwbtengine-stella clear-code-projects/Super-Pirate-World code-yeongyu/wobble-rush-3d
        CoolSpring8/celeste-lite copy/iwbtc cubeww/I-Wanna-Be-The-Unity-Engine-Cube-Edition
        cubeww/ImJtool cubeww/imjtool-cpp cubeww/IWBT-GMS2_3-Engine-YoYoYo-Edition
        curt-gamedev/I-Wanna-Return-0 ddnet/ddnet ddnet/ddnet-rs deathkiller/jazz2-native
        DeGezondeRoker/IWBTG-Fangame ersingvn/ludra fabiangreffrath/jumpnbump Fragsurf/airaccel
        frogatto/frogatto fuyuuutuly/I-Wanna-Be-The-Unity-Engine-Yuuutu-Edition
        gdquest-demos/godot-platformer-2d happymimimix/IWBTC-Linux helladecimal/faux-guy
        horizonzzzz/iwanna-gm8-web-engine idigital/IWBTG-HTML5-Port idocohenman-del/driftlight
        iwVerve/Verve-GM82-Engine iwVerve/YoYoYo-Engine-Verve-Edition
        jakesgordon/javascript-tiny-platformer jcaldwell-labs/tario Jools64/IWBTG-C-Engine
        JustInk-Soul/I-Wanna-Be-The-Engine-Gamemaker-YoyoyoG-Edition K-Adam/catmario
        Kampijo/I-Wanna-Be-The-Hero Karasukaigan/unity-i-wanna-maker Kayinnasaki/IWBTG
        KingSlendy/I-Wanna-Be-The-King-Studio-Engine KingSlendy/I-Wanna-Start-A-Party
        KingSlendy/K-R-GMS2-Engine Klazen108/cubetech Klazen108/IWannaBeTheJavaEngine
        Klazen108/IWBTSEngine-YoYoYo-Edition-MPMod KOBUGE-Incubator/bob-adventures
        Koixauy/I-wanna-be-the-engine-daknew-edition m2-md/canvas-side-scroller-from-scratch
        mattias800/pocket-peak mcube-12139/yoyoyo-engine-gms2 mpmamaci/rump-and-jun
        nataliexists/scratalie Neos33/I-wanna-know-whats-in-my-Desktop Nikaple/iw-nikaple-server
        Nikaple/iwbt-nikaple-engine Nikaple/iwbt-nikaple-engine-doc nugamus/iwbtg-collection
        nxengine/nxengine-evo omicronrex/aiwana.html omicronrex/i-wanna-catch-the-clown
        omicronrex/renex2-engine orzephyrous/IWBT-GM8.2-Engine-Zephyr-Edition oyvind-stromsvik/spelunky
        patrickgh3/jtool patronus-ai/supertux-speedrun PGgamer2/IWBTG.ts pjasicek/OpenClaw
        RandomFangamer/BetterBlock redeclipse/base ReloadedK-git/ReloadedKs-Godot-Fangame-Engine
        Renhoex/Delicious-Spike-Engine roblabla/IWBTOR sbiermanlytle/iioengine Secretchronicles/TSC
        SfumatoCannon/I-wanna-be-the-engine-suku-edition shacha086/I_wanna_learn_godot
        SimonLarsen/sienna SlayHorizon/godot-2d-platformer-demo Stabyourself/mari0 STJr/SRB2
        supertux/supertux TeamForbiddenLLC/warfork-qfusion teeworlds/teeworlds TerryCavanagh/VVVVVV
        TheMagicFlute/The-Magic-Flute-Engine TheZero3546/i-wanna-be-the-godot-engine
        tijit/very-small-engine tombackert/ninja-game triqui/triqui-engine vstyler96/iwbte-godot
        WangYiBen0/Ruleste wayou/t-rex-runner xnt/luna-adventures xonotic/xonotic
        YoYoYoDude/I_Wanna_GMS2_YoYo_Edition YoYoYoDude/YoYoYo_Engine yueminm/IWannaBeTheGuyGameEditor
        Zurai/fangame-death-counter zynthlabsio/apex-ascent
    """.split(),
    "tiles": """
        26F-Studio/Techmino aduros/wasm4 CrazyFox04/Tetris-cpp davidgtonge/redux-tetris
        dchau360/frozen-bubble-sdl3 fchange/tetris_for_laya fph/bastet gabrielecirulli/2048
        jakesgordon/javascript-tetris nullpomino/nullpomino panel-attack/panel-game pinebit/jev-tetris
    """.split(),
    "tabletop": """
        braedonsaunders/parlour ehgzao/DungeonScoundrel
    """.split(),
    "board": """
        Eyad1-dev/connect4-ai fogleman/MisterQueen tripodxu/board-games yunusemreyldz07/SoloEngine
    """.split(),
    "physics": """
        benburrill/asteroidal-lander Bharath2/fx2d-physics-engine danielknobe/blobbyvolley2
        Enigma-Game/Enigma eozgit/footballsim gcgarriga/apollo-docking-game iamkun/tower_game
        JotJunior/space-pinball js13kGames/prism mgerdes/Open-Golf Neverball/neverball NewKrok/nape-js
        pygame/stuntcat zanwei/ball-model-picker
    """.split(),
    "spatial": """
        ArtsoftEntertainment/rocksndiamonds fabiottini/ricochet-robot fastrgv/hbox fogleman/rush
        h8man/Load-n-Lock hellojanpacan/hayao-js increpare/PuzzleScript Jeevan-0508/ruleshift
        js13kGames/13th-floor js13kGames/xx142-b2exe kilobyte/pushover mpSchrader/gym-sokoban
        Pingus/pingus Qalthos/Tile-World SimonN/LixD taniarascia/sokoban utilForever/baba-is-auto
        VictorZakharov/supaplex-deepseek-v4-f
    """.split(),
    "racing": """
        abhas9/neon-roads adonis-singh/TMNF-C agateau/pixelwheels alexichepura/bevy_garage
        ArmagetronAd/armagetronad BenjaminWFox/unicorn-drift-js13kgames-2026 BKcore/HexGL
        Blizzeq/neuro-racer-lab craigoley/neon-drift cschweda/slotcarsim
        dante01yoon/codex-3d-racing-game-new depixeled-chris/gta7 extremetuxracer fazal305/raceforge
        hunghdvn/car-racing ishanmanjrekar/topdown-2d-car-engine jakesgordon/javascript-racer
        jeiel85/drift-duel juzzlin/DustRacing2D KartKrewDev/RingRacers makarov-mm/ai-racing-benchmark
        mbutler/pirate-cup mreinhofferxd-pixel/Ghostline2DRacerRL sebayaki/roadster speed-dreams
        stuntrally/stuntrally3 supertuxkart/stk-code torcs trigger-rally VDrift/vdrift xmoto/xmoto
        ZazaGdev/night-rally zhangxiaohe-2016/pocket-turbo-kingdom
    """.split(),
    "rhythm": """
        ahrazzle/typejoy CadenzaVR/cadenza Cliftan/bias-beat ctbot000/rhythm-game donth77/vibez.surf
        etternagame/etterna GIider/ringbeat JohannesRabauer/twang MarcoZorn/Metronomicon
        mxthevs/chartbuster OBdangshang07/Opus5_rhythm_game performous/performous ppy/osu
        religa/stepfever stepmania/stepmania stevederico/rockstar-hero YARC-Official/YARG
        YARC-Official/YARG.Core
    """.split(),
    "arcade": """
        chatton/Pacman cykod/quintus2 daleharvey/pacman fishfolk/punchy
        franzenzenhofer/pong-in-a-favicon giotiskl/Canvas-Bird Guisardo/arkanoid-multiplayer
        hakan-gecili/pacman-arena Horsti95/Flappy-Remix jakesgordon/javascript-breakout
        jonathanperis/speedy-bird-lynx jplenio/skybobble Minjia-Hu/retro-arcade pygame/solarwolf
        RomaRogov/scenoco-three SimonLarsen/mrrescue tetsuya-dev-jp/jev-pacman TMHSDigital/GH-Arcade
        Tombarr/kaios-frogger ValorZard/Quad-Fighter-2 WolfireGames/lugaru ZoliQua/Arcade-Game-Center
    """.split(),
    "logic": """
        cecton/egui-nonogram eee555/ms-toollib ghewgill/puzzles hneemann/Digital
    """.split(),
}

# 榜单缺少明确仓库字段时，根据 harness/adapters 的来源说明或适配器源码补充。
ADAPTER_REPOS = {
    "andymai/ecsia": "ext_js_ecsia",
    "atomic14/harmless": "ext_js_harmless",
    "battle-slug/ascii-typescript-shooter": "ext_js_ascii_ts_shooter",
    "benburrill/asteroidal-lander": "ext_js_asteroidal_lander",
    "Bharath2/fx2d-physics-engine": "ext_cpp_fx2d_physics",
    "Blizzeq/neuro-racer-lab": "ext_js_neuro_racer_lab",
    "braedonsaunders/parlour": "ext_js_parlour",
    "chatton/Pacman": "ext_js_pacman",
    "CoolSpring8/celeste-lite": "ext_js_celeste_lite",
    "cykod/quintus2": "ext_js_quintus2_artillery ext_js_quintus2_breakout ext_js_quintus2_space_shooter",
    "dante01yoon/codex-3d-racing-game-new": "ext_js_codex_3d_racing",
    "eozgit/footballsim": "ext_js_footballsim",
    "fchange/tetris_for_laya": "ext_py_tetris_for_laya ext_py_tetris_laya",
    "forbiddenlink/briarwake": "ext_js_briarwake",
    "h8man/Load-n-Lock": "ext_cpp_load_n_lock",
    "hakan-gecili/pacman-arena": "ext_py_pacman_arena",
    "hellojanpacan/hayao-js": "ext_js_hayao_js_lumen ext_js_hayao_js_small_flame ext_js_hayao_js_sokoban",
    "hunghdvn/car-racing": "ext_js_velocity_rush",
    "idocohenman-del/driftlight": "ext_js_driftlight",
    "jeiel85/drift-duel": "ext_js_drift_duel",
    "JotJunior/space-pinball": "ext_js_space_pinball",
    "jplenio/skybobble": "ext_js_skybobble",
    "js13kGames/prism": "ext_js_prism",
    "js13kGames/xx142-b2exe": "ext_xx142_b2exe",
    "makarov-mm/ai-racing-benchmark": "ext_cpp_ai_racing_benchmark",
    "Mansour-ElCheikh/StarDefender-Alpha": "ext_js_star_defender",
    "MarcoZorn/Metronomicon": "ext_js_metronomicon",
    "masabinhok/lettermancer": "ext_js_lettermancer",
    "mdkess/claude-game": "ext_js_claude_game_fresh_survival ext_js_claude_game_prestige_wave10",
    "Minjia-Hu/retro-arcade": "ext_js_retro_arcade",
    "mpmamaci/rump-and-jun": "ext_js_rump_and_jun",
    "mreinhofferxd-pixel/Ghostline2DRacerRL": "ext_py_ghostline_racer",
    "mxthevs/chartbuster": "ext_js_chartbuster",
    "NewKrok/nape-js": "ext_js_nape_js",
    "phoboslab/underrun": "ext_underrun",
    "RomaRogov/scenoco-three": "ext_js_scenoco_three_breakout ext_js_scenoco_three_race ext_js_scenoco_three_td",
    "sbiermanlytle/iioengine": "ext_js_iioengine_platformer ext_js_iioengine_racer ext_js_iioengine_scrollshooter",
    "simonw/battledrones": "ext_js_battledrones",
    "soham2008xyz/cs2-clone": "ext_js_cs2_clone",
    "stevederico/rockstar-hero": "ext_js_rockstar_hero",
    "Sunwood-ai-labs/jev-flight-combat": "ext_js_jev_flight_combat",
    "TMHSDigital/GH-Arcade": "ext_js_gh_arcade_astro ext_js_gh_arcade_glide ext_js_gh_arcade_lander",
    "tomasz-grzeskowiak/witch-and-whiskers": "ext_js_witch_and_whiskers",
    "VictorZakharov/supaplex-deepseek-v4-f": "ext_js_supaplex",
    "ZazaGdev/night-rally": "ext_js_night_rally",
    "ZoliQua/Arcade-Game-Center": "ext_js_zoliqua_arcade_breakout ext_js_zoliqua_arcade_pacman ext_js_zoliqua_arcade_tetris",
    "ZoliQua/Space-Invaders-Game": "ext_js_zoliqua_invaders ext_ts_zoliqua_invaders",
}


DEFINITIONS = {
    "catalog_entries": "games.json 中按完整 repo 单列的目录条目，含工具、引擎和合集。按代表玩法分类，不加入环境总数。",
    "environments": "榜单不同 game_id 的数量。同一游戏的不同版本、难度、微型环境可分属多个 ID。",
    "levels": "按 (game_id, level_id) 去重。保留原始关卡 ID，包括种子、策略后缀与整套关卡共用一个 ID 的情况。",
    "runs": "榜单 entries 记录数，包含基线、搜索失败、空操作等记录。",
    "replays": "榜单引用、与环境和关卡等字段相符的不同本地 run_file 数。动作文件不代表可观看视频或独立复跑成功。",
    "nonempty_replays": "本地回放中 actions 非空的文件数。空操作也可能是有效的默认策略。",
    "empty_replays": "本地回放中 actions 为空的文件数，已计入回放总数。",
    "cleared_runs": "对榜单每条记录调用 scripts/build_site.py 的 is_cleared。达标是站点判定，不等同于双跑校验、最优解或通关整个游戏。",
    "cleared_levels": "至少有一条达标记录的 (game_id, level_id) 数。",
    "cleared_environments": "至少有一条达标记录的 game_id 数。",
    "catalog_links": "用榜单 extra 中完整仓库名或适配器来源关联目录。一对多按环境分别计数，未关联只表示未建立对应关系。",
    "wave76": "原始 CSV 的完整快照。最后三列仅描述 Wave 76 当时的展示情况，不计入本地回放数。",
    "conflicts": "同一条记录可出现在多个检查项中，不应把各项相加。目录与环境类别不同通常源于同一合集包含多种玩法。",
    "clear_flag": "回放顶层的 solved、cleared 或 is_cleared 布尔值与站点达标结果相异。每个文件计一次。",
    "clear_rule_on_raw_file": "把同一站点函数直接用于原始文件时，结果与应用于榜单条目时不同。两者的 extra 字段可能不同。",
    "cleared_empty_actions": "站点判定达标且动作列表为空的回放。",
    "double_run_flag": "原始文件和榜单的 verified_double_run 标记不同。null 表示缺少标记，不等于校验失败。",
}


def read_json(path):
    return json.loads(path.read_bytes())


def load_wave76(csv_path=None):
    """Use the original CSV or just its embedded rows, never previous computed counts."""
    if csv_path is not None:
        with csv_path.open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.reader(stream)
            if next(reader, None) != HEADER:
                raise ValueError("Wave 76 CSV 列名不符")
            rows = [row[:2] + [int(x) for x in row[2:]] for row in reader]
    else:
        rows = read_json(OUTPUT)["wave76"]["rows"]
    # 原件带 BOM 和 LF。规范化换行后校验，允许跨平台复制。
    stream = io.StringIO()
    csv.writer(stream, lineterminator="\n").writerows([HEADER, *rows])
    if hashlib.sha256(stream.getvalue().encode("utf-8-sig")).hexdigest() != WAVE76_SHA256:
        raise ValueError("Wave 76 清单与原始快照不符，请核对来源、行序和计数")
    return rows


def index_wave(rows):
    by_name = {name: key for key, (name, _) in CATEGORIES.items()}
    index = {}
    for row in rows:
        if len(row) != len(HEADER):
            raise ValueError(f"CSV 列数错误: {row!r}")
        name, gid, *numbers = row
        if not gid or gid in index or name not in by_name:
            raise ValueError(f"CSV 分类未知、game_id 为空或重复: {row!r}")
        if (any(type(n) is not int or n < 0 for n in numbers)
                or not 0 < numbers[0] <= numbers[1] or numbers[2] > numbers[1]):
            raise ValueError(f"CSV 数值无效: {row!r}")
        index[gid] = (by_name[name], *numbers[:3])
    return index


def require_same_ids(label, expected, actual):
    expected, actual = set(expected), set(actual)
    if expected != actual:
        raise ValueError(f"{label} 未分类: {sorted(actual - expected)}，已缺失: {sorted(expected - actual)}")


def catalog_index(games):
    by_repo = {}
    for category, repos in CATALOG_REPOS.items():
        for repo in repos:
            if repo in by_repo or category not in CATEGORIES:
                raise ValueError(f"目录重复或分类不明: {repo}")
            by_repo[repo] = category
    repos = [game["repo"] for game in games]
    if len(set(repo.lower() for repo in repos)) != len(repos):
        raise ValueError("games.json 存在重复 repo")
    require_same_ids("games.json", by_repo, repos)
    return by_repo


def catalog_links(groups, catalog):
    # 完整路径匹配，避免把同名仓库、微型仿真或只有相似词的项目合并。
    names = {repo.lower(): repo for repo in catalog}
    links = {}
    for repo, ids in ADAPTER_REPOS.items():
        for gid in ids.split():
            if gid not in groups or repo not in catalog or gid in links:
                raise ValueError(f"适配器关联无效: {gid} -> {repo}")
            links[gid] = (repo, "adapter")
    for gid, entries in groups.items():
        for entry in entries:
            extra = entry.get("extra") or {}
            for field in ("upstream_repo", "upstream_url", "repo_url", "repo", "repo_slug"):
                raw = str(extra.get(field, "")).strip().lower().rstrip("/")
                repo = names.get(raw.removeprefix("https://github.com/").removesuffix(".git"))
                if repo:
                    if gid in links and links[gid][0] != repo:
                        raise ValueError(f"{gid} 关联多个目录仓库: {links[gid][0]}, {repo}")
                    links[gid] = (repo, "leaderboard")
    return links


def replay_stats(entries, files, issues):
    """Count bound files and flag differing interpretations without changing site labels."""
    cleared_levels = set()
    cleared_runs = nonempty = 0
    for entry in entries:
        path = entry["run_file"]
        if path not in files:
            raise ValueError(f"回放不存在或被重复引用: {path}")
        run = read_json(files.pop(path))
        for key in ("game_id", "level_id", "agent_id", "rng_seed", "determinism_hash", "final_score"):
            if run[key] != entry[key]:
                raise ValueError(f"{path} 与榜单 {key} 不符")
        if not isinstance(run["actions"], list) or len(run["actions"]) != entry["action_count"]:
            raise ValueError(f"{path} 动作数与榜单不符")
        nonempty += bool(run["actions"])
        cleared = is_cleared(entry)
        if cleared:
            cleared_runs += 1
            cleared_levels.add(entry["level_id"])
            if not run["actions"]:
                issues["cleared_empty_actions"].append(path)
        if run.get("verified_double_run") != entry.get("verified_double_run"):
            issues["double_run_flag"].append({"run_file": path, "leaderboard": entry.get("verified_double_run"),
                                              "replay": run.get("verified_double_run")})
        raw_clear = is_cleared(run)
        if raw_clear != cleared:
            issues["clear_rule_on_raw_file"].append({"run_file": path, "site": cleared, "raw": raw_clear})
        flags = {key: run[key] for key in ("solved", "cleared", "is_cleared")
                 if isinstance(run.get(key), bool) and run[key] != cleared}
        if flags:
            issues["clear_flag"].append({"run_file": path, "site": cleared, "replay": flags})
    return {
        "levels": len({entry["level_id"] for entry in entries}),
        "runs": len(entries), "replays": len(entries), "nonempty_replays": nonempty,
        "empty_replays": len(entries) - nonempty,
        "cleared_runs": cleared_runs, "cleared_levels": len(cleared_levels),
    }


def build_report(rows, root=ROOT):
    wave = index_wave(rows)
    sources = {}

    def load_source(name):
        data = (root / name).read_bytes()
        sources[name] = hashlib.sha256(data).hexdigest()
        return json.loads(data)

    leaderboard = load_source("data/leaderboard.json")
    groups = defaultdict(list)
    for entry in leaderboard["entries"]:
        if not entry["game_id"] or not entry["level_id"]:
            raise ValueError("榜单存在空 game_id 或 level_id")
        groups[entry["game_id"]].append(entry)
    require_same_ids("leaderboard.json", set(wave) | set(POST_WAVE76_ENVS), groups)
    for gid, (category, reason) in REVISIONS.items():
        if gid not in wave or category not in CATEGORIES or category == wave[gid][0] or not reason:
            raise ValueError(f"主玩法修订无效: {gid} -> {category}")
    for gid, (category, reason) in POST_WAVE76_ENVS.items():
        if gid in wave or category not in CATEGORIES or not reason:
            raise ValueError(f"Wave 76 后新增环境分类无效: {gid} -> {category}")
    if leaderboard["total_runs"] != len(leaderboard["entries"]) or leaderboard["total_envs"] != len(groups):
        raise ValueError("榜单的 total_runs 或 total_envs 与 entries 不符")
    games = load_source("data/games.json")
    catalog = catalog_index(games)
    genres = {g["repo"]: g["genre"] for g in games}
    links = catalog_links(groups, catalog)
    files = {f.relative_to(root).as_posix(): f for f in (root / "submissions/runs").glob("*.json")}
    issues = {key: [] for key in (
        "category_revisions", "catalog_category", "wave76_counts", "clear_flag",
        "clear_rule_on_raw_file", "cleared_empty_actions", "double_run_flag",
    )}
    categories = {
        key: {"id": key, "name": name, "description": intro,
              "counts": Counter(catalog_entries=len(CATALOG_REPOS[key])),
              "game_ids": [], "catalog_repos": CATALOG_REPOS[key]}
        for key, (name, intro) in CATEGORIES.items()
    }
    environments = []
    for gid, entries in sorted(groups.items()):
        if gid in wave:
            original, levels, runs, cleared = wave[gid]
            category = original
            if gid in REVISIONS:
                category, reason = REVISIONS[gid]
                repo = links.get(gid, (None, None))[0]
                issues["category_revisions"].append({
                    "game_id": gid, "from": original, "to": category, "reason": reason,
                    "catalog_genre": genres.get(repo), "example_metric": entries[0]["metric_label"],
                })
            stats = replay_stats(entries, files, issues)
            for key, old in (("levels", levels), ("runs", runs), ("cleared_runs", cleared)):
                if stats[key] != old:
                    issues["wave76_counts"].append({
                        "game_id": gid, "metric": key, "wave76": old, "current": stats[key],
                    })
        else:
            category = POST_WAVE76_ENVS[gid][0]
            stats = replay_stats(entries, files, issues)
        group = categories[category]
        group["game_ids"].append(gid)
        group["counts"].update(stats)
        group["counts"].update(environments=1, cleared_environments=int(stats["cleared_runs"] > 0))
        env = {"game_id": gid, "category_id": category, **stats}
        if gid in links:
            repo, source = links[gid]
            env.update(catalog_repo=repo, link_source=source)
            if catalog[repo] != category:
                issues["catalog_category"].append({
                    "game_id": gid, "repo": repo, "genre": genres[repo],
                    "catalog": catalog[repo], "environment": category,
                })
        environments.append(env)
    issues["unlisted_replays"] = sorted(files)
    totals = Counter()
    for group in categories.values():
        totals.update(group["counts"])
    linked_repos = {r for r, _ in links.values()}
    return {
        "schema_version": 1, "source_sha256": sources, "definitions": DEFINITIONS,
        "totals": totals,
        "catalog_links": {"linked_environments": len(links), "linked_repos": len(linked_repos),
                          "unlinked_environments": len(groups) - len(links),
                          "unlinked_repos": len(catalog) - len(linked_repos)},
        "conflict_counts": {k: len(v) for k, v in issues.items()},
        "categories": list(categories.values()), "conflicts": issues, "environments": environments,
        "wave76": {
            "csv_sha256": WAVE76_SHA256, "columns": HEADER,
            "totals": {"environments": len(rows), "levels": sum(r[2] for r in rows),
                       "runs": sum(r[3] for r in rows), "cleared_runs": sum(r[4] for r in rows),
                       "illustrations": sum(r[5] for r in rows), "redirects": sum(r[6] for r in rows),
                       "online_native_replays": sum(r[7] for r in rows)},
            "rows": rows,
        },
    }


def render(report):
    return json.dumps(report, ensure_ascii=False, indent=2) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", type=Path, help="指定原始 Wave 76 environments.csv，默认使用内嵌快照")
    parser.add_argument("--check", action="store_true", help="校验已生成文件，不写入")
    args = parser.parse_args(argv)
    try:
        report = build_report(load_wave76(args.csv))
        content = render(report)
        if args.check:
            if OUTPUT.read_bytes() != content.encode("utf-8"):
                print("统计文件与当前输入不一致，请重新生成。", file=sys.stderr)
                return 1
        else:
            OUTPUT.write_text(content, encoding="utf-8")
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print(f"统计失败: {exc}", file=sys.stderr)
        return 2
    print(json.dumps({"totals": report["totals"], "conflict_counts": report["conflict_counts"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
