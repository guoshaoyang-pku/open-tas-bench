import time
from utils import get_canonical_moves, apply_move, count_pegs, is_goal_state_version_a, create_search_result

# Depth-First Search algorithm
def dfs_search(initial_state, time_limit):
    start_time = time.time()
    frontier = [initial_state]  # Stack
    explored = {initial_state}
    parent_dict = {}
    nodes_expanded = 0
    peak_nodes = 1
    
    while frontier:
        # Time check
        if time.time() - start_time > time_limit:
            best = min(explored, key=lambda s: count_pegs(s))
            return create_search_result(best, "Goal not reached - Time Limit.", nodes_expanded, peak_nodes, parent_dict)
        
        peak_nodes = max(peak_nodes, len(frontier) + len(explored))
        
        # Get last element from stack
        current = frontier.pop()
        nodes_expanded += 1
        
        # Reached goal state?
        if is_goal_state_version_a(current):
            return create_search_result(current, "Goal reached: one peg in the center (31 moves).", nodes_expanded, peak_nodes, parent_dict)
        
        # Add moves in reverse order (LIFO)
        moves = get_canonical_moves(current)
        for move in reversed(moves):
            child = apply_move(current, move)
            if child not in explored:
                explored.add(child)
                parent_dict[child] = (current, move)
                frontier.append(child)
    
    best = min(explored, key=lambda s: count_pegs(s))
    return create_search_result(best, f"Goal not reached - best attempt ended with {count_pegs(best)} pegs remaining (within limits).", nodes_expanded, peak_nodes, parent_dict)

