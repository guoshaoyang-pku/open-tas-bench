#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <limits>
#include <random>
#include <sstream>
#include <string>
#include <vector>

// Zero-edit include of upstream src/Battleship.cpp with main renamed so we can
// call upstream place_ship() and strike() directly without interactive I/O.
#define main upstream_main
#include "Battleship.cpp"
#undef main

namespace {

using Board = std::array<std::array<char, BOARD_SIZE>, BOARD_SIZE>;

struct ShipSpec {
    char mark;
    int size;
};

constexpr std::array<ShipSpec, 4> FLEET = {{
    {'D', DESTROYER_SIZE},
    {'S', SUBMARINE_SIZE},
    {'B', BATTLESHIP_SIZE},
    {'C', CARRIER_SIZE},
}};

constexpr int TOTAL_SHIP_CELLS = DESTROYER_SIZE + SUBMARINE_SIZE + BATTLESHIP_SIZE + CARRIER_SIZE;

struct Placement {
    char mark;
    int size;
    int row;
    int col;
    char dir;
};

std::string json_escape(const std::string &s) {
    std::string out;
    out.reserve(s.size());
    for (char c : s) {
        if (c == '\\') out += "\\\\";
        else if (c == '"') out += "\\\"";
        else if (c == '\n') out += "\\n";
        else out += c;
    }
    return out;
}

Board make_empty_board() {
    Board b{};
    for (auto &row : b) {
        for (auto &cell : row) {
            cell = '~';
        }
    }
    return b;
}

std::string board_to_flat_string(const Board &b) {
    std::string s;
    s.reserve(BOARD_SIZE * BOARD_SIZE);
    for (int r = 0; r < BOARD_SIZE; ++r) {
        for (int c = 0; c < BOARD_SIZE; ++c) {
            s.push_back(b[r][c]);
        }
    }
    return s;
}

void upstream_place_ship_det(Board &board, const Placement &p) {
    std::ostringstream oss;
    std::ostringstream in_buf;
    in_buf << p.row << " " << p.col << " " << p.dir << "\n";
    std::istringstream iss(in_buf.str());

    auto *old_cin = std::cin.rdbuf(iss.rdbuf());
    auto *old_cout = std::cout.rdbuf(oss.rdbuf());
    place_ship(board, p.size, p.mark);
    std::cin.rdbuf(old_cin);
    std::cout.rdbuf(old_cout);
}

void upstream_strike_det(Board &enemy, int r, int c) {
    std::ostringstream oss;
    std::ostringstream in_buf;
    in_buf << r << " " << c << "\n";
    std::istringstream iss(in_buf.str());

    auto *old_cin = std::cin.rdbuf(iss.rdbuf());
    auto *old_cout = std::cout.rdbuf(oss.rdbuf());
    strike(1, enemy);
    std::cin.rdbuf(old_cin);
    std::cout.rdbuf(old_cout);
}

int count_remaining_mark(const Board &b, char mark) {
    int cnt = 0;
    for (int r = 0; r < BOARD_SIZE; ++r) {
        for (int c = 0; c < BOARD_SIZE; ++c) {
            if (b[r][c] == mark) ++cnt;
        }
    }
    return cnt;
}

int count_total_remaining(const Board &b) {
    int cnt = 0;
    for (int r = 0; r < BOARD_SIZE; ++r) {
        for (int c = 0; c < BOARD_SIZE; ++c) {
            char ch = b[r][c];
            if (ch == 'D' || ch == 'S' || ch == 'B' || ch == 'C') ++cnt;
        }
    }
    return cnt;
}

std::vector<Placement> parse_layout(const std::string &spec) {
    // Format: "D:r,c,d;S:r,c,d;B:r,c,d;C:r,c,d"
    std::vector<Placement> res;
    std::stringstream ss(spec);
    std::string tok;
    while (std::getline(ss, tok, ';')) {
        if (tok.empty()) continue;
        auto colon = tok.find(':');
        if (colon == std::string::npos || colon != 1) {
            throw std::runtime_error("Invalid layout token: " + tok);
        }
        char mark = tok[0];
        int size = 0;
        for (const auto &sp : FLEET) {
            if (sp.mark == mark) size = sp.size;
        }
        if (size == 0) {
            throw std::runtime_error("Unknown ship mark: " + tok);
        }
        std::stringstream ts(tok.substr(2));
        std::string r_s, c_s, d_s;
        if (!std::getline(ts, r_s, ',') || !std::getline(ts, c_s, ',') || !std::getline(ts, d_s, ',')) {
            throw std::runtime_error("Malformed placement fields: " + tok);
        }
        res.push_back(Placement{mark, size, std::stoi(r_s), std::stoi(c_s), d_s[0]});
    }
    if (res.size() != FLEET.size()) {
        throw std::runtime_error("Layout must specify exactly 4 ships (D,S,B,C)");
    }
    return res;
}

// Observed board states for zero-cheat policy:
// '?' = unknown, 'O' = miss, 'H' = unsunk hit, 'S' = sunk hit
using ObsBoard = std::array<std::array<char, BOARD_SIZE>, BOARD_SIZE>;

std::pair<int, int> pick_linear_scan(const ObsBoard &obs) {
    for (int r = 0; r < BOARD_SIZE; ++r) {
        for (int c = 0; c < BOARD_SIZE; ++c) {
            if (obs[r][c] == '?') return {r, c};
        }
    }
    return {-1, -1};
}

std::pair<int, int> pick_prob_density_tas(
    const ObsBoard &obs,
    const std::array<bool, 4> &alive
) {
    std::array<std::array<int64_t, BOARD_SIZE>, BOARD_SIZE> scores{};
    bool has_unsunk_hit = false;
    for (int r = 0; r < BOARD_SIZE; ++r) {
        for (int c = 0; c < BOARD_SIZE; ++c) {
            if (obs[r][c] == 'H') {
                has_unsunk_hit = true;
                break;
            }
        }
        if (has_unsunk_hit) break;
    }

    for (size_t si = 0; si < FLEET.size(); ++si) {
        if (!alive[si]) continue;
        int len = FLEET[si].size;

        // Horizontal placements
        for (int r = 0; r < BOARD_SIZE; ++r) {
            for (int c = 0; c + len <= BOARD_SIZE; ++c) {
                bool valid = true;
                int hit_overlap = 0;
                int unknown_cnt = 0;
                for (int k = 0; k < len; ++k) {
                    char st = obs[r][c + k];
                    if (st == 'O' || st == 'S') {
                        valid = false;
                        break;
                    }
                    if (st == 'H') ++hit_overlap;
                    if (st == '?') ++unknown_cnt;
                }
                if (!valid || unknown_cnt == 0) continue;
                int64_t weight = 1;
                if (has_unsunk_hit) {
                    if (hit_overlap == 0) continue;
                    weight = static_cast<int64_t>(hit_overlap) * static_cast<int64_t>(hit_overlap) * 1000LL;
                }
                for (int k = 0; k < len; ++k) {
                    if (obs[r][c + k] == '?') scores[r][c + k] += weight;
                }
            }
        }

        // Vertical placements
        for (int r = 0; r + len <= BOARD_SIZE; ++r) {
            for (int c = 0; c < BOARD_SIZE; ++c) {
                bool valid = true;
                int hit_overlap = 0;
                int unknown_cnt = 0;
                for (int k = 0; k < len; ++k) {
                    char st = obs[r + k][c];
                    if (st == 'O' || st == 'S') {
                        valid = false;
                        break;
                    }
                    if (st == 'H') ++hit_overlap;
                    if (st == '?') ++unknown_cnt;
                }
                if (!valid || unknown_cnt == 0) continue;
                int64_t weight = 1;
                if (has_unsunk_hit) {
                    if (hit_overlap == 0) continue;
                    weight = static_cast<int64_t>(hit_overlap) * static_cast<int64_t>(hit_overlap) * 1000LL;
                }
                for (int k = 0; k < len; ++k) {
                    if (obs[r + k][c] == '?') scores[r + k][c] += weight;
                }
            }
        }
    }

    int64_t best_score = -1;
    int best_r = -1;
    int best_c = -1;
    for (int r = 0; r < BOARD_SIZE; ++r) {
        for (int c = 0; c < BOARD_SIZE; ++c) {
            if (obs[r][c] != '?') continue;
            if (scores[r][c] > best_score) {
                best_score = scores[r][c];
                best_r = r;
                best_c = c;
            }
        }
    }

    // Fallback if ever needed (shouldn't happen for valid fleet feedback)
    if (best_r == -1) return pick_linear_scan(obs);
    return {best_r, best_c};
}

}  // namespace

int main(int argc, char **argv) {
    std::string layout_spec;
    std::string agent = "prob_density_tas";
    int budget = 55;
    int seed = 107;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--layout" && i + 1 < argc) layout_spec = argv[++i];
        else if (a == "--agent" && i + 1 < argc) agent = argv[++i];
        else if (a == "--budget" && i + 1 < argc) budget = std::stoi(argv[++i]);
        else if (a == "--seed" && i + 1 < argc) seed = std::stoi(argv[++i]);
        else {
            std::cerr << "Unknown arg: " << a << "\n";
            return 2;
        }
    }

    if (layout_spec.empty()) {
        std::cerr << "Missing --layout\n";
        return 2;
    }

    auto t0 = std::chrono::steady_clock::now();

    std::vector<Placement> placements = parse_layout(layout_spec);
    Board board = make_empty_board();
    for (const auto &p : placements) {
        upstream_place_ship_det(board, p);
    }

    // Verify all 14 ship cells were placed cleanly by upstream place_ship().
    if (count_total_remaining(board) != TOTAL_SHIP_CELLS) {
        std::cerr << "Invalid layout placement; expected " << TOTAL_SHIP_CELLS
                  << " cells, got " << count_total_remaining(board) << "\n";
        return 3;
    }

    // Track original cell coordinates for each ship strictly for emitting
    // standard Battleship "sunk" feedback (policy never reads this directly).
    std::array<std::vector<std::pair<int, int>>, 4> ship_cells;
    for (int r = 0; r < BOARD_SIZE; ++r) {
        for (int c = 0; c < BOARD_SIZE; ++c) {
            for (size_t si = 0; si < FLEET.size(); ++si) {
                if (board[r][c] == FLEET[si].mark) {
                    ship_cells[si].push_back({r, c});
                }
            }
        }
    }

    ObsBoard obs{};
    for (auto &row : obs) {
        for (auto &cell : row) cell = '?';
    }
    std::array<bool, 4> alive{true, true, true, true};

    std::vector<int> actions;
    std::vector<std::string> outcomes;
    int hits = 0;
    int misses = 0;
    int ships_sunk = 0;
    bool solved = false;

    for (int shot = 0; shot < budget; ++shot) {
        std::pair<int, int> move;
        if (agent == "linear_scan") {
            move = pick_linear_scan(obs);
        } else if (agent == "prob_density_tas") {
            move = pick_prob_density_tas(obs, alive);
        } else {
            std::cerr << "Unknown agent: " << agent << "\n";
            return 2;
        }
        int r = move.first;
        int c = move.second;
        if (r < 0 || c < 0) break;

        char before = board[r][c];
        upstream_strike_det(board, r, c);
        char after = board[r][c];
        actions.push_back(r * BOARD_SIZE + c);

        if (after == 'X' && (before == 'D' || before == 'S' || before == 'B' || before == 'C')) {
            ++hits;
            obs[r][c] = 'H';
            std::string out = "hit";
            for (size_t si = 0; si < FLEET.size(); ++si) {
                if (FLEET[si].mark == before && alive[si]) {
                    if (count_remaining_mark(board, before) == 0) {
                        alive[si] = false;
                        ++ships_sunk;
                        for (const auto &sc : ship_cells[si]) {
                            obs[sc.first][sc.second] = 'S';
                        }
                        out = std::string("sunk_") + before;
                    }
                    break;
                }
            }
            outcomes.push_back(out);
        } else if (after == 'O' && before == '~') {
            ++misses;
            obs[r][c] = 'O';
            outcomes.push_back("miss");
        } else {
            outcomes.push_back("invalid");
        }

        if (count_total_remaining(board) == 0) {
            solved = true;
            break;
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    double wall_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

    int shots_used = static_cast<int>(actions.size());
    int score = solved ? (TOTAL_SHIP_CELLS + (budget - shots_used)) : hits;

    std::cout << "{";
    std::cout << "\"board_size\":" << BOARD_SIZE << ",";
    std::cout << "\"agent\":\"" << json_escape(agent) << "\",";
    std::cout << "\"seed\":" << seed << ",";
    std::cout << "\"budget\":" << budget << ",";
    std::cout << "\"layout\":\"" << json_escape(layout_spec) << "\",";
    std::cout << "\"total_ship_cells\":" << TOTAL_SHIP_CELLS << ",";
    std::cout << "\"shots_used\":" << shots_used << ",";
    std::cout << "\"hits\":" << hits << ",";
    std::cout << "\"misses\":" << misses << ",";
    std::cout << "\"ships_sunk\":" << ships_sunk << ",";
    std::cout << "\"remaining_ship_cells\":" << count_total_remaining(board) << ",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"final_score\":" << score << ",";
    std::cout << "\"actions\":[";
    for (size_t i = 0; i < actions.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << actions[i];
    }
    std::cout << "],";
    std::cout << "\"outcomes\":[";
    for (size_t i = 0; i < outcomes.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << "\"" << json_escape(outcomes[i]) << "\"";
    }
    std::cout << "],";
    std::cout << "\"final_board\":\"" << json_escape(board_to_flat_string(board)) << "\",";
    std::cout << "\"wall_ms\":" << wall_ms;
    std::cout << "}\n";
    return 0;
}
