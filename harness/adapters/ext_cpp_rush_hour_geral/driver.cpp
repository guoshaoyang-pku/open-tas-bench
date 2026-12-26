#include <algorithm>
#include <chrono>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <unordered_set>
#include <utility>
#include <vector>

#include "BitBoard.h"
#include "Solver.h"

using RUSH::BitBoard;
using RUSH::idPair;
using RUSH::myHash;
using RUSH::Solver;

struct CarSpec {
    char orient;  // 'H' or 'V'
    int line;     // row for H, col for V
    int start;    // start col for H, start row for V
    int len;      // 2 or 3
};

struct PuzzleSpec {
    std::string id;
    std::string tier;
    std::string description;
    std::vector<CarSpec> cars;  // cars[0] is always the red car on row 2
};

static std::vector<PuzzleSpec> get_puzzles() {
    return {
        {
            "p01_easy_gate",
            "easy",
            "Single vertical gate blocking the red car on row 2",
            {
                {'H', 2, 1, 2},
                {'V', 3, 1, 2},
            },
        },
        {
            "p02_easy_double",
            "easy",
            "Two vertical blockers with a horizontal lock underneath",
            {
                {'H', 2, 0, 2},
                {'V', 2, 0, 3},
                {'H', 3, 1, 2},
                {'V', 4, 2, 2},
                {'H', 4, 4, 2},
            },
        },
        {
            "p03_medium_cascade",
            "medium",
            "Three-stage vertical cascade clearing the middle exit lane",
            {
                {'H', 2, 1, 2},
                {'V', 0, 0, 3},
                {'H', 0, 1, 2},
                {'V', 3, 0, 3},
                {'V', 4, 1, 2},
                {'H', 3, 0, 2},
                {'V', 2, 4, 2},
                {'H', 5, 3, 2},
                {'V', 5, 2, 3},
            },
        },
        {
            "p04_classic_card01",
            "medium",
            "Classic 6x6 puzzle #1 layout with bottom horizontal truck",
            {
                {'H', 2, 1, 2},
                {'H', 0, 0, 2},
                {'V', 0, 1, 3},
                {'V', 0, 4, 2},
                {'H', 4, 4, 2},
                {'V', 5, 0, 3},
                {'V', 3, 1, 3},
                {'H', 5, 2, 3},
            },
        },
        {
            "p05_classic_card02",
            "medium",
            "Classic 6x6 puzzle #2 with packed bottom row",
            {
                {'H', 2, 0, 2},
                {'H', 0, 0, 2},
                {'V', 3, 0, 2},
                {'V', 5, 0, 3},
                {'V', 2, 2, 2},
                {'H', 3, 3, 2},
                {'V', 4, 4, 2},
                {'H', 4, 0, 2},
                {'H', 5, 0, 3},
            },
        },
        {
            "p06_hard_corridor",
            "hard",
            "Tight corridor with alternating horizontal and vertical trucks",
            {
                {'H', 2, 1, 2},
                {'V', 0, 0, 2},
                {'H', 0, 1, 3},
                {'V', 4, 0, 2},
                {'V', 5, 0, 3},
                {'V', 3, 1, 3},
                {'H', 3, 0, 2},
                {'V', 2, 3, 2},
                {'H', 4, 3, 2},
                {'H', 5, 2, 3},
                {'H', 1, 1, 2},
            },
        },
        {
            "p07_hard_card11",
            "hard",
            "Dense 6x6 layout with nested vertical and horizontal locks",
            {
                {'H', 2, 0, 2},
                {'V', 0, 0, 2},
                {'H', 0, 1, 2},
                {'V', 3, 0, 3},
                {'V', 5, 0, 3},
                {'V', 2, 2, 2},
                {'H', 3, 3, 2},
                {'V', 4, 4, 2},
                {'H', 4, 0, 2},
                {'H', 5, 0, 3},
            },
        },
        {
            "p08_expert_card40",
            "expert",
            "Crowded 6x6 expert layout inspired by Rush Hour card #40",
            {
                {'H', 2, 3, 2},
                {'V', 0, 0, 3},
                {'H', 0, 1, 2},
                {'V', 4, 0, 2},
                {'V', 1, 1, 2},
                {'V', 2, 1, 2},
                {'V', 5, 1, 3},
                {'H', 3, 0, 3},
                {'V', 3, 3, 2},
                {'H', 5, 0, 2},
                {'H', 5, 3, 2},
                {'H', 4, 4, 2},
            },
        },
    };
}

static bool build_board(const PuzzleSpec &p, BitBoard &bb, std::string &err) {
    bb.clear();
    int occ[6][6] = {};
    int line_cars[2][6][2];
    int line_len[2][6][2];
    int line_num[2][6] = {};

    for (const auto &c : p.cars) {
        int m = (c.orient == 'H') ? 0 : 1;
        if (c.orient != 'H' && c.orient != 'V') {
            err = "bad orient";
            return false;
        }
        if (c.line < 0 || c.line >= 6 || c.start < 0 || c.len < 2 || c.len > 3 || c.start + c.len > 6) {
            err = "car out of bounds";
            return false;
        }
        if (line_num[m][c.line] >= 2) {
            err = "more than 2 same-orient cars in one line";
            return false;
        }
        int idx = line_num[m][c.line]++;
        line_cars[m][c.line][idx] = c.start;
        line_len[m][c.line][idx] = c.len;

        for (int d = 0; d < c.len; ++d) {
            int r = (m == 0) ? c.line : (c.start + d);
            int col = (m == 0) ? (c.start + d) : c.line;
            if (occ[r][col]) {
                std::ostringstream oss;
                oss << "overlap at (" << r << "," << col << ")";
                err = oss.str();
                return false;
            }
            occ[r][col] = 1;
            int bit = (m == 0) ? col : r;
            bb[m][c.line] |= static_cast<unsigned char>(1u << bit);
            if (m == 0) bb.rowCnt[c.line]++;
            else bb.colCnt[c.line]++;
        }
    }
    for (int m = 0; m < 2; ++m) {
        for (int k = 0; k < 6; ++k) {
            int cnt = (m == 0) ? bb.rowCnt[k] : bb.colCnt[k];
            if (cnt == 5) {
                int s0 = line_cars[m][k][0], l0 = line_len[m][k][0];
                int s1 = line_cars[m][k][1], l1 = line_len[m][k][1];
                int first_len = (s0 < s1) ? l0 : l1;
                if (first_len == 3) {
                    bb[m][k] |= static_cast<unsigned char>(1u << 7);
                }
            }
        }
    }
    return true;
}

static std::string board_to_ascii(const BitBoard &bb) {
    char grid[6][6];
    for (int r = 0; r < 6; ++r)
        for (int c = 0; c < 6; ++c)
            grid[r][c] = '.';
    for (int r = 0; r < 6; ++r) {
        for (int c = 0; c < 6; ++c) {
            bool h = (bb[0][r] & (1u << c)) != 0;
            bool v = (bb[1][c] & (1u << r)) != 0;
            if (h && v) grid[r][c] = 'X';
            else if (h) grid[r][c] = (r == 2) ? 'R' : 'H';
            else if (v) grid[r][c] = 'V';
        }
    }
    std::string out;
    for (int r = 0; r < 6; ++r) {
        for (int c = 0; c < 6; ++c) out.push_back(grid[r][c]);
        if (r < 5) out.push_back('\n');
    }
    return out;
}

static std::string diff_action(const BitBoard &a, const BitBoard &b) {
    for (int m = 0; m < 2; ++m) {
        for (int k = 0; k < 6; ++k) {
            unsigned char ma = a[m][k] & 0x3Fu;
            unsigned char mb = b[m][k] & 0x3Fu;
            if (ma != mb) {
                unsigned char cleared = static_cast<unsigned char>(ma & ~mb);
                unsigned char added = static_cast<unsigned char>(mb & ~ma);
                int f_old = 6, l_old = -1, f_new = 6, l_new = -1;
                for (int i = 0; i < 6; ++i) {
                    if (cleared & (1u << i)) { f_old = std::min(f_old, i); l_old = std::max(l_old, i); }
                    if (added & (1u << i)) { f_new = std::min(f_new, i); l_new = std::max(l_new, i); }
                }
                int delta = 0;
                int start_idx = 0;
                // Infer car shift direction and magnitude
                if (f_new > f_old) {
                    // Moved right/down
                    // Count trailing bits in cleared vs added
                    int shift = 0;
                    unsigned char tmp = static_cast<unsigned char>(ma);
                    for (int s = 1; s <= 4; ++s) {
                        unsigned char diff_bits = static_cast<unsigned char>(ma ^ mb);
                        (void)diff_bits;
                        // Extract individual segment matching
                        break;
                    }
                    // General segment extraction for 1 or 2 cars
                    (void)tmp; (void)shift;
                }
                auto segs = [&](unsigned char bits, int cnt, unsigned char raw) {
                    std::vector<std::pair<int,int>> res;
                    int i = 0;
                    while (i < 6) {
                        if (!(bits & (1u << i))) { ++i; continue; }
                        int j = i;
                        while (j < 6 && (bits & (1u << j))) ++j;
                        int seg_len = j - i;
                        if (cnt == 4 && seg_len == 4) {
                            res.push_back({i, 2});
                            res.push_back({i + 2, 2});
                        } else if (cnt == 5 && seg_len == 5) {
                            if (raw & (1u << 7)) { res.push_back({i, 3}); res.push_back({i + 3, 2}); }
                            else { res.push_back({i, 2}); res.push_back({i + 2, 3}); }
                        } else {
                            res.push_back({i, seg_len});
                        }
                        i = j;
                    }
                    return res;
                };
                int cnt = (m == 0) ? a.rowCnt[k] : a.colCnt[k];
                auto sa = segs(ma, cnt, a[m][k]);
                auto sb = segs(mb, cnt, b[m][k]);
                if (sa.size() == sb.size()) {
                    for (size_t idx = 0; idx < sa.size(); ++idx) {
                        if (sa[idx].first != sb[idx].first) {
                            start_idx = sa[idx].first;
                            delta = sb[idx].first - sa[idx].first;
                            break;
                        }
                    }
                }
                std::ostringstream oss;
                oss << (m == 0 ? "H" : "V") << ":" << k << ":" << start_idx << "->" << (start_idx + delta);
                return oss.str();
            }
        }
    }
    return "NOOP";
}

static void gen_moves_line(const BitBoard &board, int m, int k, int l, unsigned char mask,
                           bool move_right, std::vector<BitBoard> &out) {
    BitBoard nb(board);
    int pos = l;
    while (true) {
        nb[m][k] &= ~mask;
        if (move_right) {
            nb[m][k] <<= 1;
            if (nb[m][k] & mask) break;
            nb[m][k] |= mask;
            ++pos;
            if (pos >= 6 || nb.conflict(m, k, pos)) break;
        } else {
            nb[m][k] >>= 1;
            if (nb[m][k] & mask) break;
            nb[m][k] |= mask;
            --pos;
            if (pos < 0 || nb.conflict(m, k, pos)) break;
        }
        out.push_back(nb);
    }
}

static std::vector<BitBoard> generate_neighbors(const BitBoard &board) {
    std::vector<BitBoard> out;
    for (int m = 0; m < 2; ++m) {
        for (int k = 0; k < 6; ++k) {
            int bitCnt = (m == 0) ? board.rowCnt[k] : board.colCnt[k];
            switch (bitCnt) {
                case 2:
                case 3:
                    gen_moves_line(board, m, k, board.first_bit(m, k), 0, false, out);
                    gen_moves_line(board, m, k, board.last_bit(m, k), 0, true, out);
                    break;
                case 4: {
                    int l1 = board.first_bit(m, k), r2 = board.last_bit(m, k);
                    int r1 = l1 + 1, l2 = r2 - 1;
                    unsigned char mask1 = static_cast<unsigned char>((1u << l2) | (1u << r2));
                    unsigned char mask2 = static_cast<unsigned char>((1u << l1) | (1u << r1));
                    gen_moves_line(board, m, k, l1, mask1, false, out);
                    gen_moves_line(board, m, k, r1, mask1, true, out);
                    gen_moves_line(board, m, k, l2, mask2, false, out);
                    gen_moves_line(board, m, k, r2, mask2, true, out);
                    break;
                }
                case 5: {
                    int l1 = board.first_bit(m, k), r2 = board.last_bit(m, k);
                    if (board[m][k] & (1u << 7)) {
                        int r1 = l1 + 2, l2 = r2 - 1;
                        unsigned char mask1 = static_cast<unsigned char>((1u << l2) | (1u << r2) | (1u << 7));
                        unsigned char mask2 = static_cast<unsigned char>((1u << l1) | (1u << (l1 + 1)) | (1u << r1) | (1u << 7));
                        gen_moves_line(board, m, k, l1, mask1, false, out);
                        gen_moves_line(board, m, k, r1, mask1, true, out);
                        gen_moves_line(board, m, k, l2, mask2, false, out);
                        gen_moves_line(board, m, k, r2, mask2, true, out);
                    } else {
                        int r1 = l1 + 1, l2 = r2 - 2;
                        unsigned char mask1 = static_cast<unsigned char>((1u << l2) | (1u << (l2 + 1)) | (1u << r2));
                        unsigned char mask2 = static_cast<unsigned char>((1u << l1) | (1u << r1));
                        gen_moves_line(board, m, k, l1, mask1, false, out);
                        gen_moves_line(board, m, k, r1, mask1, true, out);
                        gen_moves_line(board, m, k, l2, mask2, false, out);
                        gen_moves_line(board, m, k, r2, mask2, true, out);
                    }
                    break;
                }
                default:
                    break;
            }
        }
    }
    return out;
}

static bool run_bounded_dfs(const BitBoard &init, int max_depth, int node_budget,
                            std::vector<BitBoard> &path, int &nodes_expanded, bool &budget_exceeded) {
    std::unordered_set<idPair, myHash> visited;
    std::vector<BitBoard> stack;
    stack.push_back(init);
    visited.insert({init.rowID(), init.colID()});
    nodes_expanded = 0;
    budget_exceeded = false;

    auto dfs = [&](auto &&self, const BitBoard &cur, int depth) -> bool {
        ++nodes_expanded;
        if (nodes_expanded > node_budget) {
            budget_exceeded = true;
            return false;
        }
        if (cur.solved()) {
            BitBoard exit_b(cur);
            int shift = 5 - cur.last_bit(0, 2);
            if (shift > 0) exit_b[0][2] <<= shift;
            stack.push_back(exit_b);
            path = stack;
            return true;
        }
        if (depth >= max_depth) return false;
        auto nbrs = generate_neighbors(cur);
        for (const auto &nb : nbrs) {
            idPair id = {nb.rowID(), nb.colID()};
            if (visited.count(id)) continue;
            visited.insert(id);
            stack.push_back(nb);
            if (self(self, nb, depth + 1)) return true;
            stack.pop_back();
            if (budget_exceeded) return false;
        }
        return false;
    };

    bool ok = dfs(dfs, init, 0);
    if (!ok) path = {init};
    return ok;
}

static std::string json_escape(const std::string &s) {
    std::string out;
    for (char c : s) {
        if (c == '"') out += "\\\"";
        else if (c == '\\') out += "\\\\";
        else if (c == '\n') out += "\\n";
        else out.push_back(c);
    }
    return out;
}

int main(int argc, char **argv) {
    std::string level_id, mode = "tas_upstream_bfs";
    int max_depth = 8;
    int budget = 5000;
    bool list_mode = false;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--list") list_mode = true;
        else if (arg == "--level" && i + 1 < argc) level_id = argv[++i];
        else if (arg == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (arg == "--max-depth" && i + 1 < argc) max_depth = std::stoi(argv[++i]);
        else if (arg == "--budget" && i + 1 < argc) budget = std::stoi(argv[++i]);
    }

    auto puzzles = get_puzzles();
    if (list_mode) {
        for (const auto &p : puzzles) {
            std::cout << p.id << " " << p.tier << " " << p.cars.size() << "\n";
        }
        return 0;
    }

    const PuzzleSpec *chosen = nullptr;
    for (const auto &p : puzzles) {
        if (p.id == level_id) { chosen = &p; break; }
    }
    if (!chosen) {
        std::cerr << "Unknown level: " << level_id << "\n";
        return 2;
    }

    BitBoard init;
    std::string err;
    if (!build_board(*chosen, init, err)) {
        std::cerr << "Invalid puzzle " << chosen->id << ": " << err << "\n";
        return 3;
    }

    auto t0 = std::chrono::steady_clock::now();
    bool solved = false;
    bool budget_exceeded = false;
    int nodes_expanded = 0;
    std::vector<BitBoard> trajectory;

    if (mode == "tas_upstream_bfs") {
        Solver solver;
        solver.setBoard(init);
        auto res = solver.solve();
        solved = res.first;
        if (res.second) {
            trajectory = *res.second;
            std::reverse(trajectory.begin(), trajectory.end());
            delete res.second;
        }
        // Count visited states via deterministic BFS replay for telemetry parity
        std::unordered_set<idPair, myHash> seen;
        std::vector<BitBoard> q;
        q.push_back(init);
        seen.insert({init.rowID(), init.colID()});
        for (size_t qi = 0; qi < q.size(); ++qi) {
            if (q[qi].solved()) { nodes_expanded = static_cast<int>(qi + 1); break; }
            for (const auto &nb : generate_neighbors(q[qi])) {
                idPair id = {nb.rowID(), nb.colID()};
                if (!seen.count(id)) {
                    seen.insert(id);
                    q.push_back(nb);
                }
            }
            if (qi + 1 == q.size()) nodes_expanded = static_cast<int>(q.size());
        }
    } else if (mode == "baseline_bounded_dfs") {
        solved = run_bounded_dfs(init, max_depth, budget, trajectory, nodes_expanded, budget_exceeded);
    } else {
        std::cerr << "Unknown mode: " << mode << "\n";
        return 4;
    }

    auto t1 = std::chrono::steady_clock::now();
    long long elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    std::vector<std::string> actions;
    for (size_t i = 1; i < trajectory.size(); ++i) {
        actions.push_back(diff_action(trajectory[i - 1], trajectory[i]));
    }

    std::cout << "{\n";
    std::cout << "  \"level_id\": \"" << json_escape(chosen->id) << "\",\n";
    std::cout << "  \"tier\": \"" << json_escape(chosen->tier) << "\",\n";
    std::cout << "  \"description\": \"" << json_escape(chosen->description) << "\",\n";
    std::cout << "  \"mode\": \"" << json_escape(mode) << "\",\n";
    std::cout << "  \"num_cars\": " << chosen->cars.size() << ",\n";
    std::cout << "  \"solved\": " << (solved ? "true" : "false") << ",\n";
    std::cout << "  \"budget_exceeded\": " << (budget_exceeded ? "true" : "false") << ",\n";
    std::cout << "  \"moves\": " << actions.size() << ",\n";
    std::cout << "  \"nodes_expanded\": " << nodes_expanded << ",\n";
    std::cout << "  \"elapsed_us\": " << elapsed_us << ",\n";
    std::cout << "  \"initial_board_str\": \"" << json_escape(board_to_ascii(init)) << "\",\n";
    std::cout << "  \"final_board_str\": \"" << json_escape(board_to_ascii(trajectory.back())) << "\",\n";
    std::cout << "  \"cars\": [";
    for (size_t i = 0; i < chosen->cars.size(); ++i) {
        const auto &c = chosen->cars[i];
        if (i) std::cout << ", ";
        std::cout << "{\"orient\": \"" << c.orient << "\", \"line\": " << c.line
                  << ", \"start\": " << c.start << ", \"len\": " << c.len << "}";
    }
    std::cout << "],\n";
    std::cout << "  \"actions\": [";
    for (size_t i = 0; i < actions.size(); ++i) {
        if (i) std::cout << ", ";
        std::cout << "\"" << json_escape(actions[i]) << "\"";
    }
    std::cout << "]\n";
    std::cout << "}\n";
    return 0;
}
