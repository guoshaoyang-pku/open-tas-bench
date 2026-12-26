#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

#include "Board.h"

namespace bench {
struct Trace {
    bool found_solution = false;
    int32_t initial_clues = 0;
    int64_t search_nodes = 0;
    int64_t backtracks = 0;
    bool budget_hit = false;
    int32_t max_filled = 0;
    int32_t best_grid[9][9] = {};
    int32_t first_grid[9][9] = {};
    int32_t initial_grid[9][9] = {};
    int32_t first_decision_count = 0;
    int32_t first_decisions[81] = {};
};

static Trace g_trace;

static bool verify_sudoku_solution(const int32_t given[9][9], const int32_t sol[9][9]) {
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

static std::string grid_to_string(const int32_t g[9][9]) {
    std::string s;
    s.reserve(81);
    for (int r = 0; r < 9; ++r) {
        for (int c = 0; c < 9; ++c) {
            s.push_back(static_cast<char>('0' + g[r][c]));
        }
    }
    return s;
}

static int count_filled(const int32_t g[9][9]) {
    int cnt = 0;
    for (int r = 0; r < 9; ++r)
        for (int c = 0; c < 9; ++c)
            if (g[r][c] != 0) ++cnt;
    return cnt;
}

static bool is_valid_move(const int32_t g[9][9], int r, int c, int v) {
    for (int i = 0; i < 9; ++i) {
        if (g[r][i] == v || g[i][c] == v) return false;
    }
    int br = (r / 3) * 3;
    int bc = (c / 3) * 3;
    for (int i = 0; i < 3; ++i)
        for (int j = 0; j < 3; ++j)
            if (g[br + i][bc + j] == v) return false;
    return true;
}

static bool naive_solve(int32_t g[9][9], int64_t max_nodes, int filled, std::vector<int32_t>& path) {
    ++g_trace.search_nodes;
    if (filled > g_trace.max_filled) {
        g_trace.max_filled = filled;
        std::memcpy(g_trace.best_grid, g, sizeof(g_trace.best_grid));
        g_trace.first_decision_count = 0;
        for (size_t i = 0; i < path.size() && i < 81; ++i) {
            g_trace.first_decisions[g_trace.first_decision_count++] = path[i];
        }
    }
    if (g_trace.search_nodes >= max_nodes) {
        g_trace.budget_hit = true;
        return false;
    }
    int er = -1, ec = -1;
    for (int r = 0; r < 9 && er == -1; ++r) {
        for (int c = 0; c < 9; ++c) {
            if (g[r][c] == 0) {
                er = r;
                ec = c;
                break;
            }
        }
    }
    if (er == -1) {
        g_trace.found_solution = true;
        std::memcpy(g_trace.first_grid, g, sizeof(g_trace.first_grid));
        g_trace.first_decision_count = 0;
        for (size_t i = 0; i < path.size() && i < 81; ++i) {
            g_trace.first_decisions[g_trace.first_decision_count++] = path[i];
        }
        return true;
    }
    for (int v = 1; v <= 9; ++v) {
        if (is_valid_move(g, er, ec, v)) {
            g[er][ec] = v;
            path.push_back(er * 81 + ec * 9 + (v - 1));
            if (naive_solve(g, max_nodes, filled + 1, path)) return true;
            path.pop_back();
            g[er][ec] = 0;
            ++g_trace.backtracks;
            if (g_trace.budget_hit) return false;
        }
    }
    return false;
}
} // namespace bench

int main(int argc, char** argv) {
    if (argc < 3) {
        std::cerr << "Usage: " << argv[0] << " <upstream|naive> <puzzle_file> [max_nodes]\n";
        return 2;
    }
    std::string mode = argv[1];
    std::string puzzle_path = argv[2];
    int64_t max_nodes = (argc >= 4) ? std::stoll(argv[3]) : 50000;

    std::ifstream in(puzzle_path);
    if (!in) {
        std::cerr << "Error: cannot open " << puzzle_path << "\n";
        return 2;
    }
    std::string puz;
    char ch;
    while (in.get(ch)) {
        if (ch >= '0' && ch <= '9') puz.push_back(ch);
    }
    if (puz.size() != 81) {
        std::cerr << "Error: puzzle must have 81 digits (got " << puz.size() << ")\n";
        return 2;
    }

    bench::g_trace = bench::Trace{};
    int32_t g_arr[9][9] = {};
    int clues = 0;
    for (int i = 0; i < 81; ++i) {
        int v = puz[i] - '0';
        g_arr[i / 9][i % 9] = v;
        bench::g_trace.initial_grid[i / 9][i % 9] = v;
        if (v != 0) ++clues;
    }
    bench::g_trace.initial_clues = clues;
    bench::g_trace.max_filled = clues;
    std::memcpy(bench::g_trace.best_grid, g_arr, sizeof(g_arr));

    auto t0 = std::chrono::steady_clock::now();
    if (mode == "upstream") {
        Board board;
        if (!board.load(puzzle_path)) {
            std::cerr << "Error: upstream Board::load failed\n";
            return 2;
        }
        SolveResult res{};
        if (board.isSolveable()) {
            res = board.solve();
        }
        bench::g_trace.backtracks = static_cast<int64_t>(res.backtracks);
        bench::g_trace.search_nodes = static_cast<int64_t>(res.backtracks) + (res.solved ? 81 - clues : 0);
        if (res.solved) {
            bench::g_trace.found_solution = true;
            bench::g_trace.first_decision_count = 0;
            for (int i = 0; i < 81; ++i) {
                int r = i / 9;
                int c = i % 9;
                int v = board.getTileValueAt(static_cast<unsigned int>(i));
                bench::g_trace.first_grid[r][c] = v;
                if (bench::g_trace.initial_grid[r][c] == 0) {
                    bench::g_trace.first_decisions[bench::g_trace.first_decision_count++] =
                        r * 81 + c * 9 + (v - 1);
                }
            }
        }
    } else if (mode == "naive") {
        std::vector<int32_t> path;
        path.reserve(81);
        bench::naive_solve(g_arr, max_nodes, clues, path);
    } else {
        std::cerr << "Unknown mode: " << mode << "\n";
        return 2;
    }
    auto t1 = std::chrono::steady_clock::now();
    int64_t elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    const int32_t (*out_grid)[9] =
        bench::g_trace.found_solution ? bench::g_trace.first_grid : bench::g_trace.best_grid;
    int filled = bench::count_filled(out_grid);
    bool valid = bench::g_trace.found_solution &&
                 bench::verify_sudoku_solution(bench::g_trace.initial_grid, out_grid);
    double pct = (100.0 * static_cast<double>(filled)) / 81.0;

    std::cout << "{";
    std::cout << "\"mode\":\"" << mode << "\",";
    std::cout << "\"solved\":" << (valid ? "true" : "false") << ",";
    std::cout << "\"valid_solution\":" << (valid ? "true" : "false") << ",";
    std::cout << "\"budget_hit\":" << (bench::g_trace.budget_hit ? "true" : "false") << ",";
    std::cout << "\"clues_count\":" << clues << ",";
    std::cout << "\"empty_cells\":" << (81 - clues) << ",";
    std::cout << "\"filled_cells\":" << filled << ",";
    std::cout << "\"solved_pct\":" << pct << ",";
    std::cout << "\"search_nodes\":" << bench::g_trace.search_nodes << ",";
    std::cout << "\"backtracks\":" << bench::g_trace.backtracks << ",";
    std::cout << "\"elapsed_us\":" << elapsed_us << ",";
    std::cout << "\"initial_grid\":\"" << bench::grid_to_string(bench::g_trace.initial_grid) << "\",";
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
