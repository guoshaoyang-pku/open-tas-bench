"""Curated 4x5 Klotski / sliding-block puzzles for ext_py_aschmied_klotski.

All boards use row-major 4x5 layout matching upstream klotski/board.py:
- -1: empty cell
-  0: 2x2 goal block (must reach bottom-center indices 17 and 18)
- >0: rectangular blocker pieces (1x2 vertical, 2x1 horizontal, or 1x1 unit)
"""
from __future__ import annotations

from typing import Dict, List

LEVELS: List[Dict[str, object]] = [
    {
        "level_id": "easy_01_direct_gate",
        "name": "Direct Gate",
        "difficulty": "easy",
        "source": "curated_warmup",
        "notes": "2x2 block blocked near the bottom by a single 2x1 bar and two 1x1 guards.",
        "squares": [
            -1, -1, -1, -1,
            -1,  0,  0, -1,
            -1,  0,  0, -1,
            -1,  1,  1, -1,
             2, -1, -1,  3,
        ],
    },
    {
        "level_id": "easy_02_narrow_corridor",
        "name": "Narrow Corridor",
        "difficulty": "easy",
        "source": "curated_warmup",
        "notes": "Simplified 4x5 corridor with two vertical pillars and a horizontal gate.",
        "squares": [
             1,  0,  0,  2,
             1,  0,  0,  2,
             3,  4,  4,  5,
            -1, -1, -1, -1,
            -1, -1, -1, -1,
        ],
    },
    {
        "level_id": "medium_01_twin_pillars",
        "name": "Twin Pillars",
        "difficulty": "medium",
        "source": "curated_reduced",
        "notes": "6-piece reduced Klotski requiring clearing a bottom horizontal bar past vertical blocks.",
        "squares": [
             1,  0,  0,  2,
             1,  0,  0,  2,
             3,  4,  5,  6,
             3,  7,  7,  6,
            -1, -1, -1, -1,
        ],
    },
    {
        "level_id": "medium_02_crossway_lock",
        "name": "Crossway Lock",
        "difficulty": "medium",
        "source": "curated_reduced",
        "notes": "8-piece staggered block configuration with two empty slots at top corners.",
        "squares": [
            -1,  0,  0, -1,
             1,  0,  0,  2,
             1,  3,  4,  2,
             5,  6,  6,  7,
             5, -1, -1,  7,
        ],
    },
    {
        "level_id": "hard_01_upstream_classic",
        "name": "Upstream Classic (aschmied)",
        "difficulty": "hard",
        "source": "upstream:klotski/board.py:initial_board",
        "notes": "Exact initial_board() from aschmied/klotski-solver (c9f1e3c55036).",
        "squares": [
            -1,  0,  0, -1,
             1,  0,  0,  2,
             1,  3,  4,  2,
             5,  6,  7,  8,
             5,  9,  9,  8,
        ],
    },
    {
        "level_id": "hard_02_heng_dao_li_ma",
        "name": "Heng Dao Li Ma (Classic)",
        "difficulty": "hard",
        "source": "classic_hrd",
        "notes": "Traditional 10-piece Huarong Dao classic layout (横刀立马).",
        "squares": [
             1,  0,  0,  2,
             1,  0,  0,  2,
             5,  9,  9,  8,
             5,  3,  4,  8,
             6, -1, -1,  7,
        ],
    },
    {
        "level_id": "hard_03_zhi_hui_ruo_ding",
        "name": "Zhi Hui Ruo Ding",
        "difficulty": "hard",
        "source": "classic_hrd",
        "notes": "Traditional 10-piece Huarong Dao layout (指挥若定).",
        "squares": [
             1,  0,  0,  2,
             1,  0,  0,  2,
             3,  9,  9,  4,
             5,  6,  7,  8,
             5, -1, -1,  8,
        ],
    },
    {
        "level_id": "expert_01_century",
        "name": "Century (L'Ane Rouge Variant)",
        "difficulty": "expert",
        "source": "classic_hrd",
        "notes": "Deep 10-piece classic sliding-block layout (Century / 世纪).",
        "squares": [
             1,  0,  0,  2,
             1,  0,  0,  2,
             3,  5,  8,  4,
             6,  5,  8,  7,
            -1,  9,  9, -1,
        ],
    },
]

LEVEL_MAP: Dict[str, Dict[str, object]] = {str(lvl["level_id"]): lvl for lvl in LEVELS}
