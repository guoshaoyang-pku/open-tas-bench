"""
Bao la Kiswahili — Utility package.

Utility modules for Bao: serialization, move generation, perft, benchmarks,
opening books, endgame tables, opening analysis, and game-tree building.
These are pure utility classes/functions — they do NOT inherit BaoAI and
do not select moves.

Modules:
    state_serializer  — StateSerializer: serialize/deserialize GameState
    move_generator    — MoveGenerator: comprehensive move generation
    perft            — Perft: performance test for move generation
    benchmark         — Benchmark: benchmark AI move selection speed
    opening_book     — OpeningBook: store/retrieve opening sequences
    endgame_table    — EndgameTable: precomputed endgame solutions
    opening_analyzer — OpeningAnalyzer: analyze opening move sequences
    game_tree        — GameTree: build and visualize game trees
"""

from bao.utils.state_serializer import StateSerializer
from bao.utils.move_generator import MoveGenerator
from bao.utils.perft import Perft
from bao.utils.benchmark import Benchmark
from bao.utils.opening_book import OpeningBook
from bao.utils.endgame_table import EndgameTable
from bao.utils.opening_analyzer import OpeningAnalyzer
from bao.utils.game_tree import GameTree, TreeNode

__all__ = [
    "StateSerializer",
    "MoveGenerator",
    "Perft",
    "Benchmark",
    "OpeningBook",
    "EndgameTable",
    "OpeningAnalyzer",
    "GameTree",
    "TreeNode",
]