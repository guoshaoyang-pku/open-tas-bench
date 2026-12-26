"""
Bao la Kiswahili — AI move-selection benchmark.

Provides the Benchmark class for measuring how fast an AI selects moves
across a set of positions, and for comparing multiple AIs side by side.

    benchmark_ai(ai, positions, num_runs=10) -> Dict[str, float]
    compare_ais(ais, positions) -> List[Dict]

Each AI is expected to follow the BaoAI interface (``select_move(state)``).
Only stdlib + bao imports are used.

Example::

    from bao.ai.base import GreedyAI
    from bao.board import GameState
    from bao.utils.benchmark import Benchmark

    ai = GreedyAI()
    positions = [GameState()]
    stats = Benchmark.benchmark_ai(ai, positions, num_runs=5)
    print(stats)  # {'avg': 0.012, 'min': 0.008, 'max': 0.019, 'std': 0.003, ...}
"""

from __future__ import annotations

import time
import statistics
from typing import List, Dict, Any, Callable

from bao.board import GameState


class Benchmark:
    """Benchmark AI move-selection speed."""

    @staticmethod
    def benchmark_ai(
        ai: Any,
        positions: List[GameState],
        num_runs: int = 10,
    ) -> Dict[str, float]:
        """Benchmark `ai` over `positions`, repeating `num_runs` times.

        For each run, each position is cloned (so the AI never mutates the
        original) and ``ai.select_move(clone)`` is timed. Returns a dict
        with avg/min/max/std (in seconds) plus total_calls and runs.
        """
        times: List[float] = []
        total_calls = 0

        for _ in range(num_runs):
            for pos in positions:
                clone = pos.clone()
                if hasattr(ai, "reset"):
                    ai.reset()
                start = time.perf_counter()
                ai.select_move(clone)
                elapsed = time.perf_counter() - start
                times.append(elapsed)
                total_calls += 1

        avg = statistics.mean(times) if times else 0.0
        std = statistics.pstdev(times) if len(times) > 1 else 0.0
        return {
            "avg": round(avg, 6),
            "min": round(min(times), 6) if times else 0.0,
            "max": round(max(times), 6) if times else 0.0,
            "std": round(std, 6),
            "total_calls": total_calls,
            "num_runs": num_runs,
            "positions": len(positions),
        }

    @staticmethod
    def compare_ais(
        ais: List[Any],
        positions: List[GameState],
        num_runs: int = 10,
    ) -> List[Dict[str, Any]]:
        """Benchmark a list of AIs on the same positions and return a
        comparison table sorted by avg time (fastest first).

        Each entry in the returned list is a dict with the AI's name and
        its benchmark statistics.
        """
        table: List[Dict[str, Any]] = []
        for ai in ais:
            stats = Benchmark.benchmark_ai(ai, positions, num_runs)
            name = getattr(ai, "name", None) or ai.__class__.__name__
            entry = {"name": name}
            entry.update(stats)
            table.append(entry)
        table.sort(key=lambda e: e.get("avg", float("inf")))
        return table

    @staticmethod
    def format_comparison(table: List[Dict[str, Any]]) -> str:
        """Pretty-print a comparison table returned by compare_ais()."""
        if not table:
            return "(no results)"
        header = f"{'AI':<20} {'avg(s)':<12} {'min(s)':<12} {'max(s)':<12} {'std(s)':<12} {'calls':<8}"
        lines = [header, "-" * len(header)]
        for row in table:
            lines.append(
                f"{row.get('name', '?'):<20} "
                f"{row.get('avg', 0):<12.6f} "
                f"{row.get('min', 0):<12.6f} "
                f"{row.get('max', 0):<12.6f} "
                f"{row.get('std', 0):<12.6f} "
                f"{row.get('total_calls', 0):<8}"
            )
        return "\n".join(lines)


__all__ = ["Benchmark"]