import time
from a_bfs import bfs_search
from b_dfs import dfs_search
from c_iddfs import iddfs_search
from d_dfs_random import dfs_random_search
from e_heuristic_dfs import heuristic_dfs_search
from f_astar import astar_search
from g_ucs import ucs_search
from utils import get_initial_state, apply_move, to_ascii_board, reconstruct_path

# Function to print results
def print_solution(result, variant, method, time_limit, elapsed_time):
    state = result['state']
    status = result['status']
    nodes_expanded = result['nodes_expanded']
    peak_nodes = result['peak_nodes']
    parent_dict = result.get('parent_dict', {})
    
    print(f"\nVariant: {variant}, Method: {method}, Time Limit: {time_limit}s")
    print(status)
    
    if state and parent_dict:
        path = reconstruct_path(state, parent_dict)
        
        if path:
            print(f"\nMoves ({len(path)} moves):")
            current_state = get_initial_state()
            print("Initial state:")
            print(to_ascii_board(current_state))
            print()
            
            for move in path:
                from_hole, over_hole, to_hole = move
                print(f"Move: {from_hole}-{over_hole}-{to_hole}")
                current_state = apply_move(current_state, move)
                print(to_ascii_board(current_state))
                print()
    
    print(f"\nElapsed time: {elapsed_time:.3f} seconds")
    print(f"Nodes expanded: {nodes_expanded}")
    print(f"Peak nodes in memory: {peak_nodes}")

# Main program
def main():
    # Get information from user
    print("Peg Solitaire Solver")
    print("=" * 50)
    
    print("\nSelect variant:")
    print("  A - Classic (Center Finish)")
    print("  B - Max-Peg (Maximize remaining pegs)")
    variant = input("\nVariant (A or B): ").strip().upper()
    
    print("\nSelect method:")
    print("  a - BFS")
    print("  b - DFS")
    print("  c - IDDFS")
    print("  d - DFS-Random")
    print("  e - DFS-Heuristic")
    print("  f - A*")
    print("  g - UCS")
    method = input("\nMethod (a-g): ").strip().lower()
    
    # Get time limit
    while True:
        try:
            time_limit = float(input("\nTime limit (seconds): ").strip())
            if time_limit <= 0:
                print("Error: time limit must be greater than 0")
                continue
            break
        except:
            print("Error: please enter a number")
    
    # Validations
    if variant not in ["A", "B"]:
        print(f"Error: variant must be A or B, got '{variant}'")
        return
    
    if method not in ["a", "b", "c", "d", "e", "f", "g"]:
        print(f"Error: method must be between a-g, got '{method}'")
        return
    
    # Method-variant compatibility
    if variant == "A" and method in ["f", "g"]:
        print(f"Error: method '{method}' is only for Version B")
        print("For Version A use: a, b, c, d, e")
        return
    
    if variant == "B" and method in ["a", "b", "c", "e"]:
        print(f"Error: method '{method}' is only for Version A")
        print("For Version B use: d, f, g")
        return
    
    # Initial state
    initial_state = get_initial_state()
    
    # Method names
    method_names = {
        "a": "BFS",
        "b": "DFS",
        "c": "IDDFS",
        "d": "DFS-Random",
        "e": "DFS-Heuristic",
        "f": "A*",
        "g": "UCS"
    }
    method_name = method_names[method]
    
    # Run algorithm
    start_time = time.time()
    
    try:
        if method == "a":
            result = bfs_search(initial_state, time_limit)
        elif method == "b":
            result = dfs_search(initial_state, time_limit)
        elif method == "c":
            result = iddfs_search(initial_state, time_limit)
        elif method == "d":
            result = dfs_random_search(initial_state, time_limit, variant)
        elif method == "e":
            result = heuristic_dfs_search(initial_state, time_limit)
        elif method == "f":
            result = astar_search(initial_state, time_limit)
        elif method == "g":
            result = ucs_search(initial_state, time_limit)
        
        elapsed_time = time.time() - start_time
        print_solution(result, variant, method_name, int(time_limit), elapsed_time)
            
    except MemoryError:
        print(f"\nVariant: {variant}, Method: {method_name}, Time Limit: {int(time_limit)}s")
        print("Goal not reached - Out of Memory.")
        elapsed_time = time.time() - start_time
        print(f"\nElapsed time: {elapsed_time:.3f} seconds")

if __name__ == "__main__":
    main()
