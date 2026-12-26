"""
Bao la Kiswahili — Analysis package.

Utility modules for analyzing Bao games and positions. These modules are
pure analysis helpers — they do NOT inherit BaoAI and do not select moves.

Modules:
    board_analyzer   — BoardAnalyzer: board-level static analysis
    move_explainer   — MoveExplainer: human-readable move/state explanations
    game_replay      — GameReplay: step through and export game history
    position_evaluator — PositionEvaluator: detailed position scoring
    threat_detector  — ThreatDetector: immediate and future threat detection
    statistics       — BaoStats: aggregate statistics across multiple games
"""

from bao.analysis.board_analyzer import BoardAnalyzer
from bao.analysis.move_explainer import MoveExplainer
from bao.analysis.game_replay import GameReplay
from bao.analysis.position_evaluator import PositionEvaluator
from bao.analysis.threat_detector import ThreatDetector
from bao.analysis.statistics import BaoStats

__all__ = [
    "BoardAnalyzer",
    "MoveExplainer",
    "GameReplay",
    "PositionEvaluator",
    "ThreatDetector",
    "BaoStats",
]