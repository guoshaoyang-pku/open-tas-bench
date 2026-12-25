import time
from utils import get_canonical_moves, apply_move, count_pegs, is_goal_state_version_a, create_search_result

# Iterative Deepening Depth-First Search algorithm
def iddfs_search(initial_state, time_limit):
    start_time = time.time()
    nodes_expanded_total = 0
    peak_nodes_total = 0
    max_depth = 31  # Maximum depth
    best_state = initial_state
    best_pegs = count_pegs(initial_state)
    
    # Depth-limited search helper function
    def dls_with_best_tracking(node, depth, explored_this_depth, parent_dict, parent=None, move=None):
        nonlocal best_state, best_pegs
        if time.time() - start_time > time_limit:
            return None, 0, len(explored_this_depth), best_state
        
        nodes_expanded = 0
        peak_nodes = len(explored_this_depth)
        local_best = None
        local_best_pegs = float('inf')
        
        # Parent tracking
        if parent is not None and move is not None:
            parent_dict[node] = (parent, move)
        
        if depth == 0:
            if is_goal_state_version_a(node):
                return node, 1, 1, node
            if count_pegs(node) < best_pegs:
                best_state = node
                best_pegs = count_pegs(node)
                local_best = node
                local_best_pegs = count_pegs(node)
            return None, 1, 1, local_best
        
        if node in explored_this_depth:
            return None, 0, len(explored_this_depth), local_best
        
        explored_this_depth.add(node)
        nodes_expanded += 1
        
        # Update best state
        if count_pegs(node) < best_pegs:
            best_state = node
            best_pegs = count_pegs(node)
            local_best = node
            local_best_pegs = count_pegs(node)
        
        moves = get_canonical_moves(node)
        for move in reversed(moves):
            child = apply_move(node, move)
            result, exp, peak, child_best = dls_with_best_tracking(child, depth - 1, explored_this_depth.copy(), parent_dict, node, move)
            nodes_expanded += exp
            peak_nodes = max(peak_nodes, peak)
            
            # Update best from child
            if child_best is not None and count_pegs(child_best) < local_best_pegs:
                local_best = child_best
                local_best_pegs = count_pegs(child_best)
            
            if result is not None:
                return result, nodes_expanded, peak_nodes, result
        
        return None, nodes_expanded, peak_nodes, local_best
    
    parent_dict = {}
    
    # Search for each depth
    for depth in range(1, max_depth + 1):
        explored = set()
        result, nodes_expanded, peak_nodes, depth_best = dls_with_best_tracking(initial_state, depth, explored, parent_dict, None, None)
        
        nodes_expanded_total += nodes_expanded
        peak_nodes_total = max(peak_nodes_total, peak_nodes)
        
        if result is not None and is_goal_state_version_a(result):
            return create_search_result(result, "Goal reached: one peg in the center (31 moves).", nodes_expanded_total, peak_nodes_total, parent_dict)
        
        if time.time() - start_time > time_limit:
            return create_search_result(best_state, "Goal not reached - Time Limit.", nodes_expanded_total, peak_nodes_total, parent_dict)
    
    return create_search_result(best_state, f"Goal not reached - best attempt ended with {best_pegs} pegs remaining (within limits).", nodes_expanded_total, peak_nodes_total, parent_dict)

