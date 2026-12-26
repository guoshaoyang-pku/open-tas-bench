"""
Bao la Kiswahili — Genetic Algorithm AI (GeneticAI).

Evolves a weight vector for a linear evaluation function via a genetic
algorithm.  Each individual is a weight vector *w*; the evaluation
function is

    eval(s, player) = Σ_i w_i · feature_i(s, player)

The population is evolved through:

    1. Fitness evaluation — play a fixed number of games against a
       baseline; fitness = net seed difference (or wins minus losses).
    2. Tournament selection — pick the best of *k* randomly sampled
       individuals.
    3. Crossover — uniform crossover of two parent weight vectors.
    4. Mutation — Gaussian perturbation of each weight with probability
       *mutation_rate*.

The best individual found so far is kept as an elitist survivor and used
for move selection.  Weights persist to / load from a JSON file.

Parameters:
    population_size (int):   number of weight vectors (default 30)
    generations    (int):   GA generations to run (default 20)
    mutation_rate  (float): per-gene mutation probability (default 0.1)
    mutation_scale (float): stddev of Gaussian mutation noise (default 0.2)
    tournament_k   (int):   tournament size for selection (default 3)
    elite_count    (int):   number of elite survivors per generation (default 1)
    weights_file   (str):   path to JSON for persisting the best weights
    seed           (int):   RNG seed for reproducibility
"""

from __future__ import annotations

import json
import os
import random
from typing import Dict, List, Optional, Tuple

from bao.ai.base import BaoAI
from bao.board import GameState, Move
from bao.engine import (
    get_valid_moves, execute_move, count_seeds, seed_difference,
    is_terminal, check_game_over,
)
from bao.config import SOUTH, NORTH, OPPONENT, PLAYER_INNER_ROW


__all__ = ["GeneticAI"]


# Feature names — the i-th entry corresponds to the i-th weight gene.
FEATURE_NAMES = [
    "seed_diff",
    "capture_diff",
    "mobility_diff",
    "nyumba_diff",
    "inner_control",
    "back_row_seeds",
    "phase_namua",
    "threat_potential",
]

_NUM_FEATURES = len(FEATURE_NAMES)


class GeneticAI(BaoAI):
    """Genetic-algorithm weight evolution for a linear evaluation function."""

    def __init__(self, population_size: int = 30, generations: int = 20,
                 mutation_rate: float = 0.1, mutation_scale: float = 0.2,
                 tournament_k: int = 3, elite_count: int = 1,
                 weights_file: Optional[str] = None, **kwargs):
        super().__init__(name="Genetic", **kwargs)
        self.population_size = int(population_size)
        self.generations = int(generations)
        self.mutation_rate = float(mutation_rate)
        self.mutation_scale = float(mutation_scale)
        self.tournament_k = int(tournament_k)
        self.elite_count = int(elite_count)
        self.weights_file = weights_file
        self._seed = kwargs.get("seed")
        self._rng = random.Random(self._seed)
        # Best evolved weights — used for move selection.
        self.best_weights: List[float] = [0.0] * _NUM_FEATURES
        self.population: List[List[float]] = self._init_population()
        self.fitness: List[float] = [0.0] * self.population_size
        self._load_weights()

    # ── Population initialization ──────────────────────────────────────────

    def _init_population(self) -> List[List[float]]:
        """Create an initial random population."""
        return [
            [self._rng.gauss(0.0, 0.5) for _ in range(_NUM_FEATURES)]
            for _ in range(self.population_size)
        ]

    # ── Feature extraction ────────────────────────────────────────────────

    def extract_features(self, state: GameState, player: str) -> List[float]:
        """Extract features for the linear evaluation function."""
        opp = OPPONENT[player]
        board = state.board
        seed_diff = float(count_seeds(state, player) - count_seeds(state, opp))
        cap_diff = float(state.captures[player] - state.captures[opp])
        my_moves = float(len(get_valid_moves(state, player)))
        opp_moves = float(len(get_valid_moves(state, opp)))
        mobility = my_moves - opp_moves
        my_nyumba = 1.0 if state.nyumba_status[player] == "functional" else 0.0
        opp_nyumba = 1.0 if state.nyumba_status[opp] == "functional" else 0.0
        nyumba = my_nyumba - opp_nyumba
        inner_ctrl = float(
            board.inner_row_seeds(player) - board.inner_row_seeds(opp)
        )
        back_seeds = float(
            board.back_row_seeds(player) - board.back_row_seeds(opp)
        )
        phase = 1.0 if state.phase == "namua" else -1.0
        # Threat potential: opponent inner-row pits facing our inner-row pits.
        my_inner_row = PLAYER_INNER_ROW[player]
        opp_inner_row = PLAYER_INNER_ROW[opp]
        threats = 0.0
        for col in range(8):
            if board.get(my_inner_row, col) > 0 and board.get(opp_inner_row, col) > 0:
                threats += 1.0
        return [seed_diff, cap_diff, mobility, nyumba,
                inner_ctrl, back_seeds, phase, threats]

    # ── Evaluation ─────────────────────────────────────────────────────────

    def evaluate_with_weights(self, state: GameState, player: str,
                              weights: List[float]) -> float:
        """Linear evaluation: Σ w_i · feature_i(s, player)."""
        feats = self.extract_features(state, player)
        return sum(w * f for w, f in zip(weights, feats))

    def evaluate(self, state: GameState, player: str) -> float:
        """Override of BaoAI.evaluate using the best evolved weights."""
        winner = check_game_over(state)
        if winner is not None:
            if winner == player:
                return 10_000.0
            return -10_000.0
        return self.evaluate_with_weights(state, player, self.best_weights)

    # ── Move selection ────────────────────────────────────────────────────

    def select_move(self, state: GameState) -> Optional[Move]:
        moves = get_valid_moves(state, state.turn)
        if not moves:
            return None
        if len(moves) == 1:
            return moves[0]
        player = state.turn
        best_move = moves[0]
        best_score = float("-inf")
        for move in moves:
            clone = state.clone()
            execute_move(clone, move)
            self.nodes_evaluated += 1
            score = self.evaluate_with_weights(clone, player, self.best_weights)
            if score > best_score:
                best_score = score
                best_move = move
        return best_move

    # ── GA evolution ───────────────────────────────────────────────────────

    def evolve(self, fitness_fn) -> None:
        """
        Run the genetic algorithm for ``self.generations`` generations.

        ``fitness_fn`` is a callable (weights: List[float]) -> float that
        evaluates an individual's fitness (typically via self-play).
        """
        for gen in range(self.generations):
            # Evaluate fitness for each individual.
            self.fitness = [fitness_fn(ind) for ind in self.population]
            # Track the best individual.
            best_idx = max(range(self.population_size),
                           key=lambda i: self.fitness[i])
            self.best_weights = list(self.population[best_idx])
            # Build next generation.
            new_pop = []
            # Elitism: carry over the top individuals.
            elite_indices = sorted(range(self.population_size),
                                    key=lambda i: self.fitness[i],
                                    reverse=True)[: self.elite_count]
            for idx in elite_indices:
                new_pop.append(list(self.population[idx]))
            # Fill the rest via tournament selection + crossover + mutation.
            while len(new_pop) < self.population_size:
                parent1 = self._tournament_select()
                parent2 = self._tournament_select()
                child = self._crossover(parent1, parent2)
                self._mutate(child)
                new_pop.append(child)
            self.population = new_pop
        # Final fitness evaluation and best-weight update.
        self.fitness = [fitness_fn(ind) for ind in self.population]
        best_idx = max(range(self.population_size),
                       key=lambda i: self.fitness[i])
        self.best_weights = list(self.population[best_idx])

    def _tournament_select(self) -> List[float]:
        """Tournament selection: pick the fittest of k random individuals."""
        k = min(self.tournament_k, self.population_size)
        contenders = self._rng.sample(
            range(self.population_size), k
        )
        best_idx = max(contenders, key=lambda i: self.fitness[i])
        return list(self.population[best_idx])

    def _crossover(self, parent1: List[float],
                   parent2: List[float]) -> List[float]:
        """Uniform crossover: each gene taken from either parent with 50% prob."""
        child = []
        for a, b in zip(parent1, parent2):
            child.append(a if self._rng.random() < 0.5 else b)
        return child

    def _mutate(self, weights: List[float]) -> None:
        """Gaussian mutation: perturb each gene with probability mutation_rate."""
        for i in range(len(weights)):
            if self._rng.random() < self.mutation_rate:
                weights[i] += self._rng.gauss(0.0, self.mutation_scale)

    # ── Persistence ────────────────────────────────────────────────────────

    def save_weights(self) -> None:
        if not self.weights_file:
            return
        d = os.path.dirname(self.weights_file)
        if d:
            os.makedirs(d, exist_ok=True)
        with open(self.weights_file, "w") as f:
            json.dump(self.best_weights, f, indent=2)

    def _load_weights(self) -> None:
        if not self.weights_file or not os.path.isfile(self.weights_file):
            return
        try:
            with open(self.weights_file, "r") as f:
                data = json.load(f)
            if isinstance(data, list) and len(data) == _NUM_FEATURES:
                self.best_weights = [float(v) for v in data]
        except (json.JSONDecodeError, ValueError):
            pass

    def reset(self) -> None:
        super().reset()
        self._rng = random.Random(self._seed)