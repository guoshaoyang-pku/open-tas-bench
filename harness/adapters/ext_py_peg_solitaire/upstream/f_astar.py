import time
from utils import get_canonical_moves, apply_move, count_pegs, get_valid_moves, is_terminal_state_version_b, create_search_result

# A* Search algorithm
def astar_search(initial_state, time_limit):
    start_time = time.time()
    counter = 0
    
    # Heuristic function
    def heuristic(state):
        remaining_pegs = count_pegs(state)
        if len(get_valid_moves(state)) == 0:
            return 0
        # Piecewise linear heuristic
        if remaining_pegs <= 10:
            return 0
        elif remaining_pegs <= 20:
            return max(0, (remaining_pegs - 8) // 6)
        else:
            return max(0, (remaining_pegs - 15) // 5)
    
    # Priority queue: (f_score, g_score, tie_breaker, state)
    g_score = {initial_state: 0}
    f_score = {initial_state: heuristic(initial_state)}
    counter += 1
    frontier = [(f_score[initial_state], 0, counter, initial_state)]
    explored = set()
    parent_dict = {}
    nodes_expanded = 0
    peak_nodes = 1
    best_terminal = None
    best_terminal_pegs = 0
    best_non_terminal = initial_state
    best_non_terminal_pegs = count_pegs(initial_state)
    
    while frontier:
        if time.time() - start_time > time_limit:
            if best_terminal is not None:
                return create_search_result(best_terminal, f"Best terminal state found with {best_terminal_pegs} remaining pegs (max within limit).", nodes_expanded, peak_nodes, parent_dict)
            else:
                return create_search_result(best_non_terminal, "Goal not reached - Time Limit.", nodes_expanded, peak_nodes, parent_dict)
        
        peak_nodes = max(peak_nodes, len(frontier) + len(explored))
        
        # Find minimum f_score (manual priority queue)
        min_idx = 0
        for i in range(1, len(frontier)):
            if frontier[i][0] < frontier[min_idx][0]:
                min_idx = i
        current_f, current_g, _, current = frontier.pop(min_idx)
        
        if current in explored:
            continue
        
        explored.add(current)
        nodes_expanded += 1
        
        # Terminal state check
        if is_terminal_state_version_b(current):
            if count_pegs(current) > best_terminal_pegs:
                best_terminal = current
                best_terminal_pegs = count_pegs(current)
            continue
        
        # Update best non-terminal state
        if count_pegs(current) > best_non_terminal_pegs:
            best_non_terminal = current
            best_non_terminal_pegs = count_pegs(current)
        
        moves = get_canonical_moves(current)
        for move in moves:
            child = apply_move(current, move)
            
            if child in explored:
                continue
            
            tentative_g = current_g + 1
            
            if child not in g_score or tentative_g < g_score[child]:
                g_score[child] = tentative_g
                f_score[child] = tentative_g + heuristic(child)
                counter += 1
                frontier.append((f_score[child], tentative_g, counter, child))
                parent_dict[child] = (current, move)
                
                if is_terminal_state_version_b(child):
                    if count_pegs(child) > best_terminal_pegs:
                        best_terminal = child
                        best_terminal_pegs = count_pegs(child)
                else:
                    if count_pegs(child) > best_non_terminal_pegs:
                        best_non_terminal = child
                        best_non_terminal_pegs = count_pegs(child)
    
    if best_terminal is not None:
        return create_search_result(best_terminal, f"Best terminal state found with {best_terminal_pegs} remaining pegs (max within limit).", nodes_expanded, peak_nodes, parent_dict)
    else:
        return create_search_result(best_non_terminal, f"Goal not reached - best attempt ended with {best_non_terminal_pegs} pegs remaining (within limits).", nodes_expanded, peak_nodes, parent_dict)

