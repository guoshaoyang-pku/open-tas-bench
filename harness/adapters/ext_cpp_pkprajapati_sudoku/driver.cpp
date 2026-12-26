#include <chrono>
#include <cstdint>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

namespace bench {
struct Trace {
    bool found_solution = false;
    int32_t solution_count = 0;
    int32_t initial_clues = 0;
    int64_t search_nodes = 0;
    int64_t backtracks = 0;
    int64_t is_safe_calls = 0;
    bool budget_hit = false;
    int64_t max_nodes = 0; // 0 = unbounded
    int32_t max_filled = 0;
    int32_t best_grid[9][9] = {};
    int32_t first_grid[9][9] = {};
    int32_t first_decision_count = 0;
    int32_t first_decisions[81] = {};
    int32_t cur_path_len = 0;
    int32_t cur_path[81] = {};
    int32_t initial_grid[9][9] = {};
};
static Trace g_trace;

static bool verify_sudoku_solution(const int given[9][9], const int sol[9][9]) {
    for (int r = 0; r < 9; ++r) {
        int mask = 0;
        for (int c = 0; c < 9; ++c) {
            int v = sol[r][c];
            if (v < 1 || v > 9) return false;
            if (given[r][c] != 0 && given[r][c] != v) return false;
            mask |= (1 << v);
        }
        if (mask != 0x3FE) return false;
    }
    for (int c = 0; c < 9; ++c) {
        int mask = 0;
        for (int r = 0; r < 9; ++r) mask |= (1 << sol[r][c]);
        if (mask != 0x3FE) return false;
    }
    for (int br = 0; br < 3; ++br) {
        for (int bc = 0; bc < 3; ++bc) {
            int mask = 0;
            for (int r = 0; r < 3; ++r) {
                for (int c = 0; c < 3; ++c) {
                    mask |= (1 << sol[br * 3 + r][bc * 3 + c]);
                }
            }
            if (mask != 0x3FE) return false;
        }
    }
    return true;
}

static std::string grid_to_string(const int g[9][9]) {
    std::string s;
    s.reserve(81);
    for (int r = 0; r < 9; ++r) {
        for (int c = 0; c < 9; ++c) {
            s.push_back(static_cast<char>('0' + g[r][c]));
        }
    }
    return s;
}

static int count_filled(const int g[9][9]) {
    int cnt = 0;
    for (int r = 0; r < 9; ++r)
        for (int c = 0; c < 9; ++c)
            if (g[r][c] != 0) ++cnt;
    return cnt;
}

static void record_best(const int g[9][9]) {
    int filled = g_trace.initial_clues + g_trace.cur_path_len;
    if (filled > g_trace.max_filled) {
        g_trace.max_filled = filled;
        for (int r = 0; r < 9; ++r)
            for (int c = 0; c < 9; ++c)
                g_trace.best_grid[r][c] = g[r][c];
        g_trace.first_decision_count = g_trace.cur_path_len;
        for (int i = 0; i < g_trace.cur_path_len && i < 81; ++i) {
            g_trace.first_decisions[i] = g_trace.cur_path[i];
        }
    }
}
} // namespace bench

// Include the instrumented upstream sudoku-solver.cpp produced at build time
#include "pk_upstream_inst.cpp"

int main(int argc, char** argv) {
    if (argc < 3) {
        std::cerr << "Usage: " << argv[0] << " <tas|baseline> <81_char_puzzle> [max_nodes]\n";
        return 2;
    }
    std::string mode = argv[1];
    std::string puz = argv[2];
    int64_t max_nodes_arg = (argc >= 4) ? std::stoll(argv[3]) : 10000;
    if (puz.size() != 81) {
        std::cerr << "Error: puzzle must be 81 characters (got " << puz.size() << ")\n";
        return 2;
    }

    bench::g_trace = bench::Trace{};
    int grid[9][9] = {};
    int clues = 0;
    for (int i = 0; i < 81; ++i) {
        char ch = puz[i];
        int v = (ch >= '1' && ch <= '9') ? (ch - '0') : 0;
        grid[i / 9][i % 9] = v;
        bench::g_trace.initial_grid[i / 9][i % 9] = v;
        bench::g_trace.best_grid[i / 9][i % 9] = v;
        if (v != 0) ++clues;
    }
    bench::g_trace.initial_clues = clues;
    bench::g_trace.max_filled = clues;

    if (mode == "baseline") {
        bench::g_trace.max_nodes = max_nodes_arg;
    } else if (mode == "tas") {
        bench::g_trace.max_nodes = 0; // unbounded exact solver
    } else {
        std::cerr << "Unknown mode: " << mode << "\n";
        return 2;
    }

    auto t0 = std::chrono::steady_clock::now();
    bool ok = solveSudoku(grid);
    auto t1 = std::chrono::steady_clock::now();
    int64_t elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    if (ok && !bench::g_trace.budget_hit) {
        bench::g_trace.found_solution = true;
        bench::g_trace.solution_count = 1;
        for (int r = 0; r < 9; ++r)
            for (int c = 0; c < 9; ++c)
                bench::g_trace.first_grid[r][c] = grid[r][c];
        bench::g_trace.first_decision_count = bench::g_trace.cur_path_len;
        for (int i = 0; i < bench::g_trace.cur_path_len && i < 81; ++i) {
            bench::g_trace.first_decisions[i] = bench::g_trace.cur_path[i];
        }
    }

    const int (*out_grid)[9] = bench::g_trace.found_solution ? bench::g_trace.first_grid : bench::g_trace.best_grid;
    int filled = bench::count_filled(out_grid);
    bool valid = bench::g_trace.found_solution && bench::verify_sudoku_solution(bench::g_trace.initial_grid, out_grid);
    double pct = (100.0 * static_cast<double>(filled)) / 81.0;

    std::cout << "{";
    std::cout << "\"mode\":\"" << mode << "\",";
    std::cout << "\"solved\":" << (valid ? "true" : "false") << ",";
    std::cout << "\"valid_solution\":" << (valid ? "true" : "false") << ",";
    std::cout << "\"budget_hit\":" << (bench::g_trace.budget_hit ? "true" : "false") << ",";
    std::cout << "\"solution_count\":" << bench::g_trace.solution_count << ",";
    std::cout << "\"clues_count\":" << clues << ",";
    std::cout << "\"empty_cells\":" << (81 - clues) << ",";
    std::cout << "\"filled_cells\":" << filled << ",";
    std::cout << "\"solved_pct\":" << pct << ",";
    std::cout << "\"search_nodes\":" << bench::g_trace.search_nodes << ",";
    std::cout << "\"backtracks\":" << bench::g_trace.backtracks << ",";
    std::cout << "\"is_safe_calls\":" << bench::g_trace.is_safe_calls << ",";
    std::cout << "\"elapsed_us\":" << elapsed_us << ",";
    std::cout << "\"final_grid\":\"" << bench::grid_to_string(out_grid) << "\",";
    std::cout << "\"actions\":[";
    for (int i = 0; i < bench::g_trace.first_decision_count; ++i) {
        if (i > 0) std::cout << ",";
        int32_t row_id = bench::g_trace.first_decisions[i];
        int r = row_id / 81;
        int c = (row_id / 9) % 9;
        int v = (row_id % 9) + 1;
        std::cout << "\"R" << r << "C" << c << "=" << v << "\"";
    }
    std::cout << "]}\n";
    return 0;
}
