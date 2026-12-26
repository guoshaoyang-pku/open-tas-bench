"""
Bao la Kiswahili — Training utilities package.

Exports all training utility classes:
    Trainer           — self-play and performance evaluation
    CurriculumTrainer — progressive-difficulty curriculum learning
    Arena             — round-robin tournament engine
    ParameterTuner    — grid/random hyperparameter search
    Evaluator         — comprehensive AI evaluation and comparison
"""

from bao.training.trainer import Trainer
from bao.training.curriculum import CurriculumTrainer
from bao.training.arena import Arena
from bao.training.parameter_tuner import ParameterTuner
from bao.training.evaluator import Evaluator

__all__ = [
    "Trainer",
    "CurriculumTrainer",
    "Arena",
    "ParameterTuner",
    "Evaluator",
]