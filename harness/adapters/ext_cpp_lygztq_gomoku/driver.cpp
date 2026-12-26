#include <algorithm>
#include <climits>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
#include <utility>
#include <vector>

#include "cppgomoku/board.h"

using gomoku::Board;

namespace {

constexpr int kH = 9;
constexpr int kW = 9;
constexpr int kWin = 5;
constexpr int kBlack = Board::kPlayerBlack;  // 1 (evaluated agent)
constexpr int kWhite = Board::kPlayerWhite;  // 0 (fixed opponent)
constexpr int kEmpty = Board::kPlayerEmpty;  // -1
constexpr int kDirs[4][2] = {{0, 1}, {1, 0}, {1, 1}, {1, -1}};
constexpr int kInf = 100000000;
constexpr int kWinScore = 1000000;

struct PositionSpec {
    const char* id;
    const char* desc;
    std::vector<int> opening_moves;  // even length -> Black to move
};

inline bool in_bounds(int r, int c) {
    return r >= 0 && r < kH && c >= 0 && c < kW;
}

inline int cell_at(Board& b, int r, int c) {
    return b.getState().state[r * kW + c];
}

inline int rc_to_move(int r, int c) {
    return r * kW + c;
}

inline std::vector<int> seq(std::initializer_list<std::pair<int, int>> pts) {
    std::vector<int> out;
    out.reserve(pts.size());
    for (const auto& p : pts) out.push_back(rc_to_move(p.first, p.second));
    return out;
}

const std::vector<PositionSpec>& get_positions() {
    static const std::vector<PositionSpec> kPositions = {
        {"pos01_center_direct",
         "Direct center opening (Black center, White adjacent diagonal)",
         seq({{4, 4}, {3, 3}, {4, 5}, {5, 4}})},
        {"pos02_diag_knight",
         "Diagonal knight-move exchange with flanking stone",
         seq({{4, 4}, {3, 5}, {5, 3}, {4, 2}, {3, 3}, {6, 2}})},
        {"pos03_horizontal_tension",
         "Horizontal pressure across middle rank",
         seq({{4, 4}, {4, 3}, {4, 5}, {3, 4}, {5, 5}, {5, 3}})},
        {"pos04_offcenter_quad",
         "Off-center quadrant battle in upper-left",
         seq({{3, 3}, {3, 4}, {2, 2}, {4, 3}, {2, 4}, {1, 1}})},
        {"pos05_double_wing_cross",
         "Double-wing symmetric cross formation",
         seq({{4, 4}, {2, 4}, {4, 2}, {4, 6}, {6, 4}, {3, 3}})},
        {"pos06_edge_pressure",
         "Lower-right tactical skirmish near board edge",
         seq({{5, 5}, {5, 6}, {6, 5}, {4, 5}, {5, 4}, {7, 5}})},
        {"pos07_asymmetric_fork",
         "Asymmetric midgame with competing diagonal lines",
         seq({{4, 4}, {3, 4}, {5, 5}, {4, 3}, {3, 5}, {5, 3}, {2, 4}, {6, 6}})},
        {"pos08_central_diamond",
         "Central diamond structure with open flanks",
         seq({{4, 4}, {3, 3}, {5, 5}, {3, 5}, {5, 3}, {4, 2}, {3, 4}, {5, 4}})},
    };
    return kPositions;
}

bool check_win_at(Board& b, int move, int color) {
    int r0 = move / kW;
    int c0 = move % kW;
    for (const auto& d : kDirs) {
        int count = 1;
        for (int s = 1; s < kWin; ++s) {
            int r = r0 + d[0] * s;
            int c = c0 + d[1] * s;
            if (!in_bounds(r, c) || cell_at(b, r, c) != color) break;
            ++count;
        }
        for (int s = 1; s < kWin; ++s) {
            int r = r0 - d[0] * s;
            int c = c0 - d[1] * s;
            if (!in_bounds(r, c) || cell_at(b, r, c) != color) break;
            ++count;
        }
        if (count >= kWin) return true;
    }
    return false;
}

int pattern_weight(int len, int open_ends) {
    if (len >= 5) return 500000;
    if (len == 4) {
        if (open_ends == 2) return 50000;
        if (open_ends == 1) return 4500;
    }
    if (len == 3) {
        if (open_ends == 2) return 4000;
        if (open_ends == 1) return 350;
    }
    if (len == 2) {
        if (open_ends == 2) return 220;
        if (open_ends == 1) return 30;
    }
    if (len == 1 && open_ends == 2) return 8;
    return 0;
}

int eval_move_for_color(Board& b, int move, int color) {
    int r0 = move / kW;
    int c0 = move % kW;
    int total = 0;
    for (const auto& d : kDirs) {
        int len = 1;
        int open_ends = 0;

        int r = r0 + d[0];
        int c = c0 + d[1];
        while (in_bounds(r, c) && cell_at(b, r, c) == color) {
            ++len;
            r += d[0];
            c += d[1];
        }
        if (in_bounds(r, c) && cell_at(b, r, c) == kEmpty) ++open_ends;

        r = r0 - d[0];
        c = c0 - d[1];
        while (in_bounds(r, c) && cell_at(b, r, c) == color) {
            ++len;
            r -= d[0];
            c -= d[1];
        }
        if (in_bounds(r, c) && cell_at(b, r, c) == kEmpty) ++open_ends;

        total += pattern_weight(len, open_ends);
    }
    return total;
}

int window_weight(int cnt, int open_ends) {
    if (cnt == 5) return 500000;
    if (cnt == 4) return open_ends == 2 ? 40000 : 4200;
    if (cnt == 3) return open_ends == 2 ? 3200 : 280;
    if (cnt == 2) return open_ends == 2 ? 180 : 20;
    if (cnt == 1) return open_ends == 2 ? 6 : 1;
    return 0;
}

int eval_board_static(Board& b, int pov_color) {
    int opp = Board::opponentColor(pov_color);
    int cur = b.currentPlayerColor();
    int score = 0;

    // Evaluate all 5-cell windows (captures gapped 4s like X_XXX, XX_XX and broken 3s)
    for (int r = 0; r < kH; ++r) {
        for (int c = 0; c < kW; ++c) {
            for (const auto& d : kDirs) {
                int r_end = r + d[0] * (kWin - 1);
                int c_end = c + d[1] * (kWin - 1);
                if (!in_bounds(r_end, c_end)) continue;

                int pov_cnt = 0;
                int opp_cnt = 0;
                for (int s = 0; s < kWin; ++s) {
                    int v = cell_at(b, r + d[0] * s, c + d[1] * s);
                    if (v == pov_color) ++pov_cnt;
                    else if (v == opp) ++opp_cnt;
                }
                if (pov_cnt > 0 && opp_cnt > 0) continue;  // blocked window
                if (pov_cnt == 0 && opp_cnt == 0) continue;

                int pr = r - d[0], pc = c - d[1];
                int nr = r_end + d[0], nc = c_end + d[1];
                int open_ends = 0;
                if (in_bounds(pr, pc) && cell_at(b, pr, pc) == kEmpty) ++open_ends;
                if (in_bounds(nr, nc) && cell_at(b, nr, nc) == kEmpty) ++open_ends;

                if (pov_cnt > 0) {
                    int w = window_weight(pov_cnt, open_ends);
                    if (cur == pov_color && pov_cnt >= 3) w = static_cast<int>(w * 1.25);
                    score += w;
                } else {
                    int w = window_weight(opp_cnt, open_ends);
                    if (cur == opp && opp_cnt >= 3) w = static_cast<int>(w * 1.35);
                    score -= w;
                }
            }
        }
    }
    return score;
}

std::vector<int> get_candidates(Board& b, int radius = 2) {
    bool has_stone = false;
    bool near_mask[kH * kW];
    std::memset(near_mask, 0, sizeof(near_mask));

    for (int r = 0; r < kH; ++r) {
        for (int c = 0; c < kW; ++c) {
            if (cell_at(b, r, c) != kEmpty) {
                has_stone = true;
                int rmin = std::max(0, r - radius);
                int rmax = std::min(kH - 1, r + radius);
                int cmin = std::max(0, c - radius);
                int cmax = std::min(kW - 1, c + radius);
                for (int rr = rmin; rr <= rmax; ++rr) {
                    for (int cc = cmin; cc <= cmax; ++cc) {
                        if (cell_at(b, rr, cc) == kEmpty) {
                            near_mask[rr * kW + cc] = true;
                        }
                    }
                }
            }
        }
    }

    std::vector<int> cands;
    if (!has_stone) {
        cands.push_back(rc_to_move(kH / 2, kW / 2));
        return cands;
    }
    for (int m = 0; m < kH * kW; ++m) {
        if (near_mask[m]) cands.push_back(m);
    }
    return cands;
}

int center_bonus(int move) {
    int r = move / kW;
    int c = move % kW;
    int dr = std::abs(r - kH / 2);
    int dc = std::abs(c - kW / 2);
    return 10 - (dr + dc);
}

int pick_greedy_1ply(Board& b, int color, double opp_weight, long long& nodes, int& out_score) {
    int opp = Board::opponentColor(color);
    std::vector<int> cands = get_candidates(b, 2);
    if (cands.empty()) {
        out_score = 0;
        return -1;
    }

    // Immediate win
    for (int m : cands) {
        ++nodes;
        if (check_win_at(b, m, color)) {
            out_score = kWinScore;
            return m;
        }
    }
    // Immediate block
    for (int m : cands) {
        ++nodes;
        if (check_win_at(b, m, opp)) {
            out_score = 500000;
            return m;
        }
    }

    int best_move = cands[0];
    int best_val = INT_MIN;
    for (int m : cands) {
        ++nodes;
        int own = eval_move_for_color(b, m, color);
        int blk = eval_move_for_color(b, m, opp);
        int val = own + static_cast<int>(opp_weight * blk) + center_bonus(m);
        if (val > best_val) {
            best_val = val;
            best_move = m;
        }
    }
    out_score = best_val;
    return best_move;
}

std::vector<std::pair<int, int>> rank_candidates(Board& b, int color, int limit) {
    int opp = Board::opponentColor(color);
    std::vector<int> cands = get_candidates(b, 2);
    std::vector<std::pair<int, int>> scored;
    scored.reserve(cands.size());
    for (int m : cands) {
        int s = eval_move_for_color(b, m, color) + eval_move_for_color(b, m, opp) + center_bonus(m);
        scored.emplace_back(s, m);
    }
    std::sort(scored.begin(), scored.end(), [](const auto& a, const auto& b) {
        if (a.first != b.first) return a.first > b.first;
        return a.second < b.second;
    });
    if (static_cast<int>(scored.size()) > limit) {
        scored.resize(limit);
    }
    return scored;
}

int alphabeta(Board& b, int depth, int alpha, int beta, int pov_color, int ply, long long& nodes) {
    ++nodes;
    int cur = b.currentPlayerColor();
    int opp = Board::opponentColor(cur);
    auto ranked = rank_candidates(b, cur, 10);
    if (ranked.empty()) return 0;

    // Immediate winning move check for current side
    for (const auto& kv : ranked) {
        if (check_win_at(b, kv.second, cur)) {
            int val = kWinScore - ply;
            return (cur == pov_color) ? val : -val;
        }
    }
    if (depth == 0) {
        return eval_board_static(b, pov_color);
    }

    // Forced block check to focus search
    std::vector<int> forced_blocks;
    for (const auto& kv : ranked) {
        if (check_win_at(b, kv.second, opp)) {
            forced_blocks.push_back(kv.second);
        }
    }
    if (!forced_blocks.empty()) {
        ranked.clear();
        for (int m : forced_blocks) ranked.emplace_back(0, m);
    }

    if (cur == pov_color) {
        int best = -kInf;
        for (const auto& kv : ranked) {
            b.play(kv.second);
            int v = alphabeta(b, depth - 1, alpha, beta, pov_color, ply + 1, nodes);
            b.undo();
            if (v > best) best = v;
            if (best > alpha) alpha = best;
            if (beta <= alpha) break;
        }
        return best;
    } else {
        int best = kInf;
        for (const auto& kv : ranked) {
            b.play(kv.second);
            int v = alphabeta(b, depth - 1, alpha, beta, pov_color, ply + 1, nodes);
            b.undo();
            if (v < best) best = v;
            if (best < beta) beta = best;
            if (beta <= alpha) break;
        }
        return best;
    }
}

int pick_alphabeta(Board& b, int color, int depth, long long& nodes, int& out_score) {
    int opp = Board::opponentColor(color);
    auto ranked = rank_candidates(b, color, 14);
    if (ranked.empty()) {
        out_score = 0;
        return -1;
    }

    // Immediate win
    for (const auto& kv : ranked) {
        ++nodes;
        if (check_win_at(b, kv.second, color)) {
            out_score = kWinScore;
            return kv.second;
        }
    }

    // Forced block
    std::vector<int> blocks;
    for (const auto& kv : ranked) {
        ++nodes;
        if (check_win_at(b, kv.second, opp)) {
            blocks.push_back(kv.second);
        }
    }
    if (blocks.size() == 1) {
        out_score = 400000;
        return blocks[0];
    }
    if (!blocks.empty()) {
        ranked.clear();
        for (int m : blocks) ranked.emplace_back(0, m);
    }

    int best_move = ranked[0].second;
    int best_val = -kInf;
    int alpha = -kInf;
    int beta = kInf;
    for (const auto& kv : ranked) {
        b.play(kv.second);
        int v = alphabeta(b, depth - 1, alpha, beta, color, 1, nodes);
        b.undo();
        if (v > best_val) {
            best_val = v;
            best_move = kv.second;
        }
        if (best_val > alpha) alpha = best_val;
    }
    out_score = best_val;
    return best_move;
}

std::string board_to_str(Board& b) {
    std::string out;
    out.reserve(kH * (kW + 1));
    for (int r = 0; r < kH; ++r) {
        if (r > 0) out.push_back('/');
        for (int c = 0; c < kW; ++c) {
            int v = cell_at(b, r, c);
            if (v == kBlack) out.push_back('@');
            else if (v == kWhite) out.push_back('O');
            else out.push_back('.');
        }
    }
    return out;
}

void print_json_int_vec(const std::vector<int>& v) {
    std::cout << "[";
    for (size_t i = 0; i < v.size(); ++i) {
        if (i > 0) std::cout << ",";
        std::cout << v[i];
    }
    std::cout << "]";
}

void print_json_ll_vec(const std::vector<long long>& v) {
    std::cout << "[";
    for (size_t i = 0; i < v.size(); ++i) {
        if (i > 0) std::cout << ",";
        std::cout << v[i];
    }
    std::cout << "]";
}

int run_match(const std::string& pos_id, const std::string& policy) {
    const PositionSpec* spec = nullptr;
    for (const auto& p : get_positions()) {
        if (pos_id == p.id) {
            spec = &p;
            break;
        }
    }
    if (!spec) {
        std::cerr << "Unknown position: " << pos_id << "\n";
        return 2;
    }

    Board b(kH, kW, kWin);
    b.initBoard(kBlack);
    for (int m : spec->opening_moves) {
        if (!b.play(m)) {
            std::cerr << "Invalid opening move " << m << " for " << pos_id << "\n";
            return 3;
        }
    }

    std::vector<int> actions;
    std::vector<int> move_players;
    std::vector<int> move_scores;
    std::vector<long long> move_nodes;
    long long total_nodes_agent = 0;
    long long total_nodes_opp = 0;
    int winner = kEmpty;  // 1=black/agent, 0=white/opp, -1=draw

    while (!b.getAvailables().empty()) {
        int cur = b.currentPlayerColor();
        long long step_nodes = 0;
        int step_score = 0;
        int mv = -1;

        if (cur == kBlack) {
            if (policy == "baseline_greedy_1ply") {
                mv = pick_greedy_1ply(b, cur, 0.70, step_nodes, step_score);
            } else if (policy == "tas_alphabeta_d3") {
                mv = pick_alphabeta(b, cur, 3, step_nodes, step_score);
            } else {
                std::cerr << "Unknown policy: " << policy << "\n";
                return 4;
            }
            total_nodes_agent += step_nodes;
        } else {
            // Fixed deterministic tactical opponent
            mv = pick_greedy_1ply(b, cur, 0.85, step_nodes, step_score);
            total_nodes_opp += step_nodes;
        }

        if (mv < 0 || !b.isValidMove(mv)) {
            std::cerr << "Illegal move chosen: " << mv << "\n";
            return 5;
        }
        bool won = check_win_at(b, mv, cur);
        b.play(mv);
        actions.push_back(mv);
        move_players.push_back(cur);
        move_scores.push_back(step_score);
        move_nodes.push_back(step_nodes);

        if (won) {
            winner = cur;
            break;
        }
    }

    const char* outcome = "draw";
    int final_score = 50;
    bool solved = false;
    if (winner == kBlack) {
        outcome = "win";
        final_score = 100;
        solved = true;
    } else if (winner == kWhite) {
        outcome = "loss";
        final_score = 0;
        solved = false;
    }

    std::cout << "{";
    std::cout << "\"pos_id\":\"" << spec->id << "\",";
    std::cout << "\"pos_desc\":\"" << spec->desc << "\",";
    std::cout << "\"policy\":\"" << policy << "\",";
    std::cout << "\"board_width\":" << kW << ",";
    std::cout << "\"board_height\":" << kH << ",";
    std::cout << "\"win_length\":" << kWin << ",";
    std::cout << "\"opening_plies\":" << spec->opening_moves.size() << ",";
    std::cout << "\"opening_moves\":";
    print_json_int_vec(spec->opening_moves);
    std::cout << ",\"actions\":";
    print_json_int_vec(actions);
    std::cout << ",\"move_players\":";
    print_json_int_vec(move_players);
    std::cout << ",\"move_scores\":";
    print_json_int_vec(move_scores);
    std::cout << ",\"move_nodes\":";
    print_json_ll_vec(move_nodes);
    std::cout << ",\"moves\":" << actions.size() << ",";
    std::cout << "\"winner\":" << winner << ",";
    std::cout << "\"outcome\":\"" << outcome << "\",";
    std::cout << "\"final_score\":" << final_score << ",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"total_nodes_agent\":" << total_nodes_agent << ",";
    std::cout << "\"total_nodes_opp\":" << total_nodes_opp << ",";
    std::cout << "\"final_board\":\"" << board_to_str(b) << "\"";
    std::cout << "}\n";
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc == 2 && std::string(argv[1]) == "--list") {
        for (const auto& p : get_positions()) {
            std::cout << p.id << "\n";
        }
        return 0;
    }
    if (argc != 3) {
        std::cerr << "Usage: " << argv[0] << " <pos_id> <baseline_greedy_1ply|tas_alphabeta_d3>\n";
        return 1;
    }
    return run_match(argv[1], argv[2]);
}
