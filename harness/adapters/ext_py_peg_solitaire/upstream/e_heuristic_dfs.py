import time
from utils import HOLE_TO_POS, get_valid_moves, apply_move, count_pegs, is_goal_state_version_a, create_search_result

# DFS with Node-Selection Heuristic algorithm
def heuristic_dfs_search(initial_state, time_limit):
    start_time = time.time()
    
    # Calculate distance to center
    def distance_to_center(hole):
        pos = HOLE_TO_POS[hole]
        center_pos = HOLE_TO_POS[17]
        return abs(pos[0] - center_pos[0]) + abs(pos[1] - center_pos[1])
    
    # Calculate heuristic score
    def heuristic_score(move):
        from_hole, over_hole, to_hole = move
        from_dist = distance_to_center(from_hole)
        over_dist = distance_to_center(over_hole)
        to_dist = distance_to_center(to_hole)
        score = to_dist - from_dist - 0.5 * over_dist
        return score
    
    frontier = [initial_state]
    explored = {initial_state}
    parent_dict = {}
    nodes_expanded = 0
    peak_nodes = 1
    best_state = initial_state
    best_pegs = count_pegs(initial_state)
    
    while frontier:
        if time.time() - start_time > time_limit:
            return create_search_result(best_state, "Goal not reached - Time Limit.", nodes_expanded, peak_nodes, parent_dict)
        
        peak_nodes = max(peak_nodes, len(frontier) + len(explored))
        
        current = frontier.pop()
        nodes_expanded += 1
        
        if is_goal_state_version_a(current):
            return create_search_result(current, "Goal reached: one peg in the center (31 moves).", nodes_expanded, peak_nodes, parent_dict)
        
        # Sort moves by heuristic
        moves = get_valid_moves(current)
        moves.sort(key=heuristic_score)  # Lower score is better
        
        for move in reversed(moves):  # Add in reverse order (LIFO)
            child = apply_move(current, move)
            if child not in explored:
                explored.add(child)
                parent_dict[child] = (current, move)
                frontier.append(child)
                
                if count_pegs(child) < best_pegs:
                    best_state = child
                    best_pegs = count_pegs(child)
    
    return create_search_result(best_state, f"Goal not reached - best attempt ended with {best_pegs} pegs remaining (within limits).", nodes_expanded, peak_nodes, parent_dict)

