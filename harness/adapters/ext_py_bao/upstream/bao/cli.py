"""
Bao la Kiswahili — Command-line interface.

Usage:
    python -m bao.cli                    # Play against AI interactively
    python -m bao.cli --ai minimax       # Choose specific AI opponent
    python -m bao.cli --ai minimax --depth 4    # Set search depth
    python -m bao.cli --tournament       # Run AI tournament
    python -m bao.cli --analyze          # Analyze a position
    python -m bao.cli --perft 3          # Performance test move generation
    python -m bao.cli --list-ais         # List all available AI modules
"""

import argparse
import sys
import time
from typing import Optional

from bao.board import GameState
from bao.engine import get_valid_moves, execute_move, check_game_over, get_board_display
from bao.config import SOUTH, NORTH, NAMUA, MTAJI


def list_ais():
    """List all available AI strategies."""
    print("\n=== Available AI Strategies ===\n")
    ais = [
        ("Random", "random", "Picks moves randomly"),
        ("Greedy Captures", "greedy", "Maximizes immediate captures"),
        ("Defensive", "defensive", "Minimizes risk and capture threats"),
        ("Positional", "positional", "Weighted positional evaluation"),
        ("Territorial", "territorial", "Controls board territory zones"),
        ("Mobility", "mobility", "Maximizes move options"),
        ("Nyumba Aware", "nyumba_aware", "Strategically manages nyumba"),
        ("Kichwa Tactics", "kichwa_tactics", "Exploits kichwa direction rules"),
        ("Endgame Solver", "endgame_solver", "Deep search for endgames"),
        ("Minimax", "minimax", "Classic minimax with alpha-beta pruning"),
        ("MTD(f)", "mtdf", "MTD(f) iterative deepening search"),
        ("SCOUT/PVS", "scout", "Principal Variation Search"),
        ("Expectimax", "expectimax", "Stochastic opponent modeling"),
        ("MCTS", "mcts", "Monte Carlo Tree Search"),
        ("MCTS Heuristic", "mcts_heuristic", "MCTS with heuristic rollouts"),
        ("MCTS RAVE", "mcts_rave", "MCTS with AMAF/RAVE values"),
        ("Genetic", "genetic", "Evolved evaluation weights"),
        ("TD Learning", "temporal_difference", "Temporal difference learning"),
        ("Q-Learning", "q_learning", "Q-learning with epsilon-greedy"),
        ("Policy Gradient", "policy_gradient", "REINFORCE policy gradient"),
        ("Actor-Critic", "actor_critic", "Actor-Critic reinforcement learning"),
        ("Neural Net", "neural_net", "Neural network evaluation"),
        ("Ensemble", "ensemble", "Combines multiple AI strategies"),
        ("Hierarchical", "hierarchical", "Phase-aware strategy switching"),
        ("Human-Like", "human_like", "Simulates human play with mistakes"),
        ("Alpha-Beta TT", "alpha_beta_transposition", "Alpha-beta with transposition tables"),
        ("Killer Moves", "killer_moves", "Alpha-beta with killer move heuristic"),
        ("Iterative Deepening", "iterative_deepening", "Time-limited iterative deepening"),
        ("Aspiration Windows", "aspiration_windows", "Alpha-beta with aspiration windows"),
        ("Quiescence", "quiescence", "Alpha-beta with quiescence search"),
        ("Paranoid", "paranoid", "Worst-case loss maximization"),
        ("Negamax", "negamax", "Negamax formulation"),
        ("NegaScout", "negascout", "NegaScout/PVS in negamax form"),
        ("SSS*", "ssstardis", "SSS* algorithm"),
        ("Best-First", "best_first", "Best-first search alpha-beta"),
    ]
    for name, key, desc in ais:
        print(f"  {name:25s} --{key:30s} {desc}")
    print()


def get_ai(key: str, **kwargs):
    """Get an AI instance by key string."""
    if key == "random":
        from bao.ai.greedy_captures import GreedyCaptureAI
        # Random is greedy with depth 0 — but we'll make a simple random AI inline
        import random
        class RandomAI:
            def __init__(self):
                self.name = "Random"
                self.nodes_evaluated = 0
            def select_move(self, state):
                moves = get_valid_moves(state, state.turn)
                self.nodes_evaluated += len(moves)
                return random.choice(moves) if moves else None
            def reset(self):
                pass
            def get_stats(self):
                return {"nodes_evaluated": self.nodes_evaluated}
        return RandomAI()

    # Map keys to module.class
    ai_map = {
        "greedy": ("bao.ai.greedy_captures", "GreedyCaptureAI"),
        "defensive": ("bao.ai.defensive", "DefensiveAI"),
        "positional": ("bao.ai.positional", "PositionalAI"),
        "territorial": ("bao.ai.territorial", "TerritorialAI"),
        "mobility": ("bao.ai.mobility", "MobilityAI"),
        "nyumba_aware": ("bao.ai.nyumba_aware", "NyumbaAwareAI"),
        "kichwa_tactics": ("bao.ai.kichwa_tactics", "KichwaTacticsAI"),
        "endgame_solver": ("bao.ai.endgame_solver", "EndgameSolverAI"),
        "minimax": ("bao.ai.minimax", "MinimaxAI"),
        "mtdf": ("bao.ai.mtdf", "MTDfAI"),
        "scout": ("bao.ai.scout", "ScoutAI"),
        "expectimax": ("bao.ai.expectimax", "ExpectimaxAI"),
        "mcts": ("bao.ai.mcts", "MCTSAI"),
        "mcts_heuristic": ("bao.ai.mcts_heuristic", "MCTSHeuristicAI"),
        "mcts_rave": ("bao.ai.mcts_rave", "MCTSRAVEAI"),
        "genetic": ("bao.ai.genetic", "GeneticAI"),
        "temporal_difference": ("bao.ai.temporal_difference", "TDAI"),
        "q_learning": ("bao.ai.q_learning", "QLearningAI"),
        "policy_gradient": ("bao.ai.policy_gradient", "PolicyGradientAI"),
        "actor_critic": ("bao.ai.actor_critic", "ActorCriticAI"),
        "neural_net": ("bao.ai.neural_net", "NeuralNetAI"),
        "ensemble": ("bao.ai.ensemble", "EnsembleAI"),
        "hierarchical": ("bao.ai.hierarchical", "HierarchicalAI"),
        "human_like": ("bao.ai.human_like", "HumanLikeAI"),
        "alpha_beta_transposition": ("bao.ai.alpha_beta_transposition", "AlphaBetaTtAI"),
        "killer_moves": ("bao.ai.killer_moves", "KillerMoveAI"),
        "iterative_deepening": ("bao.ai.iterative_deepening", "IterativeDeepeningAI"),
        "aspiration_windows": ("bao.ai.aspiration_windows", "AspirationWindowAI"),
        "quiescence": ("bao.ai.quiescence", "QuiescenceAI"),
        "paranoid": ("bao.ai.paranoid", "ParanoidAI"),
        "negamax": ("bao.ai.negamax", "NegamaxAI"),
        "negascout": ("bao.ai.negascout", "NegascoutAI"),
        "ssstardis": ("bao.ai.ssstardis", "SSSStarAI"),
        "best_first": ("bao.ai.best_first", "BestFirstAI"),
    }

    if key not in ai_map:
        print(f"Unknown AI: {key}. Use --list-ais to see options.")
        sys.exit(1)

    module_path, class_name = ai_map[key]
    import importlib
    mod = importlib.import_module(module_path)
    cls = getattr(mod, class_name)
    return cls(**kwargs)


def play_game(ai_south=None, ai_north=None, max_moves=500):
    """Run a game between two AIs or AI and human."""
    state = GameState()
    move_count = 0

    while move_count < max_moves:
        winner = check_game_over(state)
        if winner:
            print(f"\n{'='*60}")
            print(f"Game Over! Winner: {winner.upper()}")
            print(f"Total moves: {move_count}")
            print(get_board_display(state))
            return winner

        current_ai = ai_south if state.turn == SOUTH else ai_north
        if current_ai is None:
            # Human turn
            print(f"\n--- Move {move_count + 1} | {state.turn.upper()} | Phase: {state.phase} ---")
            print(get_board_display(state))
            moves = get_valid_moves(state, state.turn)
            if not moves:
                print(f"{state.turn} has no valid moves. Game over.")
                opponent = NORTH if state.turn == SOUTH else SOUTH
                print(f"Winner: {opponent.upper()}")
                return opponent

            print("\nValid moves:")
            for i, m in enumerate(moves):
                mt = "namua" if m.move_type == NAMUA else "mtaji"
                cap = " [CAPTURE]" if m.is_capture else ""
                row_col = f"row={m.row} col={m.col}" if m.row >= 0 else f"col={m.col}"
                print(f"  {i}: {mt} {row_col} dir={m.direction}{cap}")

            try:
                choice = int(input("Select move number: "))
                move = moves[choice]
            except (ValueError, IndexError):
                print("Invalid choice, skipping turn.")
                state.switch_turn()
                move_count += 1
                continue
        else:
            # AI turn
            move = current_ai.select_move(state)
            if move is None:
                print(f"\n{state.turn}'s AI returned no move. Game over.")
                opponent = NORTH if state.turn == SOUTH else SOUTH
                return opponent

        result = execute_move(state, move)
        move_count += 1
        if result:
            cap_info = f" | Captured: {result.seeds_captured}" if result.seeds_captured > 0 else ""
            nyumba_info = " | NYUMBA DESTROYED!" if result.nyumba_destroyed else ""
            print(f"Move {move_count}: {state.turn} -> {move.move_type} "
                  f"col={move.col} dir={move.direction}{cap_info}{nyumba_info}")

    print(f"\nMax moves ({max_moves}) reached. Game ends in draw.")
    return "draw"


def run_tournament(ai_keys, num_rounds=2, max_moves=300):
    """Run a round-robin tournament between AIs."""
    from bao.training.arena import Arena
    arena = Arena()
    for key in ai_keys:
        ai = get_ai(key)
        arena.add_ai(key, ai)
    arena.play_round_robin(num_rounds=num_rounds)
    results = arena.get_results()
    print("\n=== Tournament Results ===\n")
    for r in results:
        print(f"  {r['name']:25s} W:{r['wins']:3d} L:{r['losses']:3d} "
              f"D:{r['draws']:3d} Win%:{r['win_rate']:.1%}")
    return results


def run_perft(depth):
    """Run perft (performance test) for move generation."""
    from bao.utils.perft import Perft
    state = GameState()
    perft = Perft()
    start = time.time()
    count = perft.perft(state, depth)
    elapsed = time.time() - start
    print(f"\nPerft depth {depth}: {count} nodes in {elapsed:.2f}s "
          f"({count/max(elapsed,0.001):,.0f} nodes/sec)")
    return count


def main():
    parser = argparse.ArgumentParser(
        description="Bao la Kiswahili — The most complex mancala game"
    )
    parser.add_argument("--ai", type=str, default="minimax",
                        help="AI strategy key (use --list-ais to see options)")
    parser.add_argument("--depth", type=int, default=3,
                        help="Search depth for depth-based AIs")
    parser.add_argument("--ai2", type=str, default=None,
                        help="AI for north player (default: human)")
    parser.add_argument("--tournament", nargs="+", metavar="AI_KEY",
                        help="Run tournament between listed AIs")
    parser.add_argument("--rounds", type=int, default=2,
                        help="Rounds for tournament")
    parser.add_argument("--perft", type=int, metavar="DEPTH",
                        help="Run perft to given depth")
    parser.add_argument("--analyze", action="store_true",
                        help="Analyze current position")
    parser.add_argument("--list-ais", action="store_true",
                        help="List all available AI strategies")
    parser.add_argument("--max-moves", type=int, default=500,
                        help="Maximum moves before draw")

    args = parser.parse_args()

    if args.list_ais:
        list_ais()
        return

    if args.perft is not None:
        run_perft(args.perft)
        return

    if args.tournament:
        run_tournament(args.tournament, args.rounds, args.max_moves)
        return

    # Normal game: AI south vs (AI north or human)
    ai_s = get_ai(args.ai, depth=args.depth)
    ai_n = get_ai(args.ai2, depth=args.depth) if args.ai2 else None
    play_game(ai_south=ai_s, ai_north=ai_n, max_moves=args.max_moves)


if __name__ == "__main__":
    main()