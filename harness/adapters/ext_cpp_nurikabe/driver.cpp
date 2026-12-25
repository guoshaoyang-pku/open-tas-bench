#include <algorithm>
#include <array>
#include <chrono>
#include <cstdlib>
#include <exception>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <iterator>
#include <limits>
#include <map>
#include <memory>
#include <numeric>
#include <ostream>
#include <queue>
#include <random>
#include <regex>
#include <set>
#include <sstream>
#include <stdexcept>
#include <string>
#include <tuple>
#include <utility>
#include <vector>

#define private public
#define main nurikabe_upstream_main
#include "upstream/nurikabe.cpp"
#undef main
#undef private

namespace {

struct CuratedPuzzle {
    const char* id;
    const char* tier;
    int width;
    int height;
    const char* grid_str;
};

static const std::array<CuratedPuzzle, 8> CURATED_PUZZLES = {{
    {
        "wikipedia_easy", "tier1_10x10", 10, 10,
        "1   4  4 2\n"
        "          \n"
        " 1   2    \n"
        "  1   1  2\n"
        "1    3    \n"
        "  6      5\n"
        "          \n"
        "     1   2\n"
        "    2  2  \n"
        "          \n"
    },
    {
        "wikipedia_hard", "tier1_10x9", 10, 9,
        "2        2\n"
        "      2   \n"
        " 2  7     \n"
        "          \n"
        "      3 3 \n"
        "  2    3  \n"
        "2  4      \n"
        "          \n"
        " 1    2 4 \n"
    },
    {
        "nikoli_2", "tier1_10x10", 10, 10,
        "6 2 3    3\n"
        "          \n"
        "         4\n"
        "          \n"
        "    2    2\n"
        "3    5    \n"
        "          \n"
        "3         \n"
        "          \n"
        "4    5 4 1\n"
    },
    {
        "nikoli_4", "tier2_18x10", 18, 10,
        "  4            1 3\n"
        " 3    5   1 2     \n"
        "       5 3        \n"
        "            2 3   \n"
        "  4             3 \n"
        " 3             4  \n"
        "   1 1            \n"
        "        3 4       \n"
        "     1 1   5    5 \n"
        "4 4            3  \n"
    },
    {
        "nikoli_5", "tier2_18x10", 18, 10,
        " 1 1    1     1   \n"
        "    5    2     1  \n"
        "        1     1   \n"
        "     5         1  \n"
        "1 1       4   1   \n"
        " 1     3     7    \n"
        "  3              6\n"
        "    4   2  4      \n"
        "      5         5 \n"
        " 1           5    \n"
    },
    {
        "nikoli_7", "tier3_24x14", 24, 14,
        "    5                   \n"
        "          2 6    7 3   4\n"
        "  1    5        3 5     \n"
        " 7   6                 1\n"
        "        4               \n"
        "   1      1   5      3  \n"
        "  2  3                  \n"
        "        3   3   2  7    \n"
        "                        \n"
        "6   1    5   5   1    5 \n"
        "      6        5     3  \n"
        "   4               4    \n"
        " 5          1           \n"
        "        3 4     5       \n"
    },
    {
        "nikoli_8", "tier3_24x14", 24, 14,
        "    2 1           5 5   \n"
        "  4             12     1 \n"
        " 7      1               \n"
        "              1        3\n"
        "          7             \n"
        "6            5          \n"
        "           6           1\n"
        "9           15           \n"
        "          3            3\n"
        "             8          \n"
        "2        8              \n"
        "               4      3 \n"
        " 4     5             3  \n"
        "   8 3           2 4    \n"
    },
    {
        "nikoli_9", "tier4_36x20", 36, 20,
        "2   2  1  1               1         \n"
        "   4    3        9      8      5    \n"
        "      1        7                   5\n"
        "4      1  1  4              2    1  \n"
        "      2  3         2         1 3    \n"
        "4   2           5    2              \n"
        "       1  1 17          3 4        4 \n"
        "                 9              21  2\n"
        "2       2                 4         \n"
        "  7  4            3   13             \n"
        "          1               6    1    \n"
        "  4      2    9  1                  \n"
        "     6               3          9   \n"
        "22                  1      8  1      \n"
        "   1   6   1   4                    \n"
        "    2     2     1      1       1   1\n"
        "                  4     2           \n"
        "   3 3   2   2       8      2     3 \n"
        "            1              1        \n"
        "                3       5       5   \n"
    },
}};

std::string json_escape(const std::string& s) {
    std::ostringstream o;
    for (unsigned char c : s) {
        switch (c) {
            case '"':  o << "\\\""; break;
            case '\\': o << "\\\\"; break;
            case '\b': o << "\\b";  break;
            case '\f': o << "\\f";  break;
            case '\n': o << "\\n";  break;
            case '\r': o << "\\r";  break;
            case '\t': o << "\\t";  break;
            default:
                if (c < 0x20) {
                    o << "\\u" << std::hex << std::setw(4) << std::setfill('0') << static_cast<int>(c);
                } else {
                    o << static_cast<char>(c);
                }
        }
    }
    return o.str();
}

const char* sitrep_name(Grid::SitRep sr) {
    switch (sr) {
        case Grid::CONTRADICTION_FOUND: return "CONTRADICTION_FOUND";
        case Grid::SOLUTION_FOUND:      return "SOLUTION_FOUND";
        case Grid::KEEP_GOING:          return "KEEP_GOING";
        case Grid::CANNOT_PROCEED:      return "CANNOT_PROCEED";
        default:                        return "UNKNOWN";
    }
}

std::string serialize_grid(const Grid& g) {
    std::ostringstream oss;
    for (int y = 0; y < g.m_height; ++y) {
        if (y > 0) oss << '\n';
        for (int x = 0; x < g.m_width; ++x) {
            const Grid::State st = g.m_cells[x][y].first;
            if (st == Grid::BLACK) {
                oss << '#';
            } else if (st == Grid::WHITE) {
                oss << '.';
            } else if (st == Grid::UNKNOWN) {
                oss << '?';
            } else {
                oss << static_cast<int>(st);
                if (x + 1 < g.m_width) oss << ' ';
            }
        }
    }
    return oss.str();
}

std::string classify_rule(const std::string& msg) {
    if (msg.find("complete") != std::string::npos || msg.find("Complete") != std::string::npos) return "complete_island";
    if (msg.find("single") != std::string::npos || msg.find("liberty") != std::string::npos) return "single_liberty";
    if (msg.find("dual") != std::string::npos || msg.find("two liberties") != std::string::npos) return "dual_liberty";
    if (msg.find("unreachable") != std::string::npos || msg.find("Unreachable") != std::string::npos) return "unreachable";
    if (msg.find("pool") != std::string::npos || msg.find("Pool") != std::string::npos) return "potential_pool";
    if (msg.find("confine") != std::string::npos || msg.find("Confine") != std::string::npos) return "confinement";
    if (msg.find("hypothetical") != std::string::npos || msg.find("guess") != std::string::npos) return "hypothetical";
    if (msg.find("Contradiction") != std::string::npos) return "contradiction";
    if (msg.find("done") != std::string::npos) return "done";
    if (msg.find("stumped") != std::string::npos) return "stumped";
    return "propagation";
}

}  // namespace

int main(int argc, char** argv) {
    if (argc >= 2 && std::string(argv[1]) == "--list") {
        std::cout << "[";
        for (size_t i = 0; i < CURATED_PUZZLES.size(); ++i) {
            if (i > 0) std::cout << ",";
            const auto& p = CURATED_PUZZLES[i];
            std::cout << "{\"id\":\"" << p.id << "\",\"tier\":\"" << p.tier
                      << "\",\"width\":" << p.width << ",\"height\":" << p.height << "}";
        }
        std::cout << "]\n";
        return 0;
    }

    if (argc != 3) {
        std::cerr << "Usage: " << argv[0] << " <puzzle_id> <baseline_prop_no_guess|tas_exact_solver>\n";
        return 2;
    }

    const std::string puzzle_id = argv[1];
    const std::string solver_mode = argv[2];
    bool guessing = false;
    if (solver_mode == "baseline_prop_no_guess") {
        guessing = false;
    } else if (solver_mode == "tas_exact_solver") {
        guessing = true;
    } else {
        std::cerr << "Unknown solver_mode: " << solver_mode << "\n";
        return 2;
    }

    const CuratedPuzzle* target = nullptr;
    for (const auto& p : CURATED_PUZZLES) {
        if (puzzle_id == p.id) {
            target = &p;
            break;
        }
    }
    if (!target) {
        std::cerr << "Unknown puzzle_id: " << puzzle_id << "\n";
        return 2;
    }

    const auto t0 = std::chrono::steady_clock::now();
    Grid g(target->width, target->height, target->grid_str);
    const int initial_known = g.known();
    const int clues_count = static_cast<int>(g.m_regions.size());

    Grid::SitRep final_sr = Grid::KEEP_GOING;
    int iterations = 0;
    while (true) {
        final_sr = g.solve(true, guessing);
        if (final_sr != Grid::KEEP_GOING) {
            break;
        }
        ++iterations;
    }
    const auto t1 = std::chrono::steady_clock::now();
    const auto elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    const int total_cells = target->width * target->height;
    const int known_cells = g.known();
    const bool solved = (final_sr == Grid::SOLUTION_FOUND && known_cells == total_cells);
    const double solved_pct = total_cells > 0 ? (100.0 * static_cast<double>(known_cells) / static_cast<double>(total_cells)) : 0.0;

    std::vector<std::string> actions;
    std::map<std::string, int> rule_counts;
    int failed_guesses = 0;
    // Entry 0 is "I'm okay to go!"
    for (size_t i = 1; i < g.m_output.size(); ++i) {
        const auto& entry = g.m_output[i];
        const std::string& msg = std::get<0>(entry);
        const auto& grid_snap = std::get<1>(entry);
        const auto& updated = std::get<2>(entry);
        failed_guesses += std::get<4>(entry);
        const std::string rtag = classify_rule(msg);
        rule_counts[rtag]++;
        for (const auto& [x, y] : updated) {
            const Grid::State st = grid_snap[x][y];
            const char ch = (st == Grid::BLACK) ? 'B' : (st == Grid::WHITE ? 'W' : 'U');
            std::ostringstream a;
            a << ch << "(" << x << "," << y << ")";
            actions.push_back(a.str());
        }
    }

    std::string final_grid = serialize_grid(g);

    std::cout << "{";
    std::cout << "\"puzzle_id\":\"" << json_escape(target->id) << "\",";
    std::cout << "\"tier\":\"" << json_escape(target->tier) << "\",";
    std::cout << "\"width\":" << target->width << ",";
    std::cout << "\"height\":" << target->height << ",";
    std::cout << "\"total_cells\":" << total_cells << ",";
    std::cout << "\"clues_count\":" << clues_count << ",";
    std::cout << "\"initial_known\":" << initial_known << ",";
    std::cout << "\"black_target\":" << g.m_total_black << ",";
    std::cout << "\"solver_mode\":\"" << json_escape(solver_mode) << "\",";
    std::cout << "\"sitrep\":\"" << sitrep_name(final_sr) << "\",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"known_cells\":" << known_cells << ",";
    std::cout << "\"solved_pct\":" << std::fixed << std::setprecision(4) << solved_pct << ",";
    std::cout << "\"iterations\":" << iterations << ",";
    std::cout << "\"failed_guesses\":" << failed_guesses << ",";
    std::cout << "\"actions_count\":" << actions.size() << ",";
    std::cout << "\"elapsed_us\":" << elapsed_us << ",";
    std::cout << "\"rule_counts\":{";
    bool first = true;
    for (const auto& [k, v] : rule_counts) {
        if (!first) std::cout << ",";
        first = false;
        std::cout << "\"" << json_escape(k) << "\":" << v;
    }
    std::cout << "},";
    std::cout << "\"actions\":[";
    for (size_t i = 0; i < actions.size(); ++i) {
        if (i > 0) std::cout << ",";
        std::cout << "\"" << json_escape(actions[i]) << "\"";
    }
    std::cout << "],";
    std::cout << "\"final_grid\":\"" << json_escape(final_grid) << "\"";
    std::cout << "}\n";
    return 0;
}
