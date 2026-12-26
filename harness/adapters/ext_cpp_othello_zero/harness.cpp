// Deterministic headless match harness for HaccerKat/Othello-Zero (MIT, 8a22698d366e).
// Links directly against unmodified upstream engine/board.cpp, engine/nnue.cpp, engine/search.cpp.
//
// Usage:
//   othello_zero_harness <pos65> <agent_policy> <opponent_policy>
//
// <pos65>: 64 board chars ('.' empty, '0' black, '1' white) + 1 side-to-move char ('0' or '1').
// Policies:
//   greedy_disc      - immediate disc-count maximizer (ties broken by row-major order)
//   ab_d<N>          - upstream get_best_move(&board, 1e9, N) deterministic iterative-deepening alpha-beta
//
// Outputs a single JSON object on stdout with full move history, final counts, and board state.

#include <cstdlib>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include "board.h"
#include "search.h"

namespace {

std::string board_to_string(const Board& b) {
    std::string s;
    s.reserve(64);
    for (int r = 0; r < 8; ++r) {
        for (int c = 0; c < 8; ++c) {
            s.push_back(b.get_pos(r, c));
        }
    }
    return s;
}

std::string move_to_coord(std::pair<int, int> mv) {
    if (mv.first < 0 || mv.second < 0) return "pass";
    std::string out;
    out.push_back(static_cast<char>('a' + mv.second));
    out.push_back(static_cast<char>('1' + mv.first));
    return out;
}

int parse_depth_policy(const std::string& pol) {
    const std::string prefix = "ab_d";
    if (pol.rfind(prefix, 0) == 0 && pol.size() > prefix.size()) {
        return std::atoi(pol.substr(prefix.size()).c_str());
    }
    return -1;
}

std::pair<int, int> choose_greedy_disc(Board& board) {
    board.find_next_boards();
    if (board.next_boards.empty()) return {-1, -1};
    bool is_white = board.get_player();
    int best_score = -1000000;
    std::pair<int, int> best_mv = board.next_boards[0].second;
    for (auto& [child, mv] : board.next_boards) {
        auto [b_cnt, w_cnt] = child->get_points();
        int score = is_white ? (w_cnt - b_cnt) : (b_cnt - w_cnt);
        if (score > best_score) {
            best_score = score;
            best_mv = mv;
        }
    }
    return best_mv;
}

std::pair<int, int> choose_move(Board& board, const std::string& policy) {
    if (policy == "greedy_disc") {
        return choose_greedy_disc(board);
    }
    int depth = parse_depth_policy(policy);
    if (depth >= 1) {
        return get_best_move(&board, 1e9, depth, false);
    }
    std::cerr << "Unknown policy: " << policy << "\n";
    std::exit(2);
}

std::string json_escape(const std::string& s) {
    std::ostringstream o;
    for (char c : s) {
        if (c == '\\' || c == '"') o << '\\' << c;
        else o << c;
    }
    return o.str();
}

}  // namespace

int main(int argc, char** argv) {
    if (argc != 4) {
        std::cerr << "usage: " << argv[0] << " <pos65> <agent_policy> <opponent_policy>\n";
        return 2;
    }
    std::string pos = argv[1];
    std::string agent_policy = argv[2];
    std::string opponent_policy = argv[3];

    if (pos.size() != 65) {
        std::cerr << "expected 65-char position string, got length " << pos.size() << "\n";
        return 1;
    }

    char init_grid[8][8];
    std::memcpy(init_grid, pos.data(), 64);
    bool agent_is_white = (pos[64] == '1');

    Board* cur = new Board(init_grid, agent_is_white);
    std::string initial_board = board_to_string(*cur);
    auto [init_b, init_w] = cur->get_points();

    struct MoveRec {
        int ply;
        int turn;
        std::string side;
        std::string role;
        std::string policy;
        std::string move;
        int black_before;
        int white_before;
        int black_after;
        int white_after;
    };
    std::vector<MoveRec> history;
    int passes = 0;
    int ply = 0;
    constexpr int MAX_PLIES = 128;

    while (!cur->find_if_game_ends() && ply < MAX_PLIES) {
        bool is_white = cur->get_player();
        bool is_agent = (is_white == agent_is_white);
        const std::string& pol = is_agent ? agent_policy : opponent_policy;
        auto [b_before, w_before] = cur->get_points();

        // Clone current grid to search cleanly without mutating live tree state.
        char grid_copy[8][8];
        for (int r = 0; r < 8; ++r) {
            for (int c = 0; c < 8; ++c) {
                grid_copy[r][c] = cur->get_pos(r, c);
            }
        }
        Board search_board(grid_copy, is_white);
        std::pair<int, int> mv = choose_move(search_board, pol);
        if (mv.first < 0) {
            ++passes;
        }

        Board* next = cur->advance_move(mv.first, mv.second);
        // Copy grid out before deleting parent tree.
        char next_grid[8][8];
        for (int r = 0; r < 8; ++r) {
            for (int c = 0; c < 8; ++c) {
                next_grid[r][c] = next->get_pos(r, c);
            }
        }
        bool next_player = next->get_player();
        auto [b_after, w_after] = next->get_points();
        delete cur;
        cur = new Board(next_grid, next_player);

        history.push_back(MoveRec{
            ply + 1,
            ply,
            is_white ? "W" : "B",
            is_agent ? "agent" : "opponent",
            pol,
            move_to_coord(mv),
            b_before,
            w_before,
            b_after,
            w_after,
        });
        ++ply;
    }

    auto [final_b, final_w] = cur->get_points();
    std::string final_board = board_to_string(*cur);
    bool game_ended = cur->find_if_game_ends();
    delete cur;

    int agent_discs = agent_is_white ? final_w : final_b;
    int opp_discs = agent_is_white ? final_b : final_w;
    int disc_diff = agent_discs - opp_discs;
    std::string outcome = (disc_diff > 0) ? "agent_win" : (disc_diff < 0 ? "agent_loss" : "draw");

    std::cout << "{\n";
    std::cout << "  \"initial_board\": \"" << initial_board << "\",\n";
    std::cout << "  \"final_board\": \"" << final_board << "\",\n";
    std::cout << "  \"agent_side\": \"" << (agent_is_white ? "W" : "B") << "\",\n";
    std::cout << "  \"opponent_side\": \"" << (agent_is_white ? "B" : "W") << "\",\n";
    std::cout << "  \"agent_policy\": \"" << json_escape(agent_policy) << "\",\n";
    std::cout << "  \"opponent_policy\": \"" << json_escape(opponent_policy) << "\",\n";
    std::cout << "  \"init_black\": " << init_b << ",\n";
    std::cout << "  \"init_white\": " << init_w << ",\n";
    std::cout << "  \"final_black\": " << final_b << ",\n";
    std::cout << "  \"final_white\": " << final_w << ",\n";
    std::cout << "  \"agent_discs\": " << agent_discs << ",\n";
    std::cout << "  \"opponent_discs\": " << opp_discs << ",\n";
    std::cout << "  \"disc_diff\": " << disc_diff << ",\n";
    std::cout << "  \"outcome\": \"" << outcome << "\",\n";
    std::cout << "  \"game_ended\": " << (game_ended ? "true" : "false") << ",\n";
    std::cout << "  \"passes\": " << passes << ",\n";
    std::cout << "  \"total_plies\": " << history.size() << ",\n";
    std::cout << "  \"actions\": [\n";
    for (size_t i = 0; i < history.size(); ++i) {
        const auto& m = history[i];
        std::cout << "    {\"ply\": " << m.ply
                  << ", \"turn\": " << m.turn
                  << ", \"side\": \"" << m.side
                  << "\", \"role\": \"" << m.role
                  << "\", \"policy\": \"" << json_escape(m.policy)
                  << "\", \"move\": \"" << m.move
                  << "\", \"black_before\": " << m.black_before
                  << ", \"white_before\": " << m.white_before
                  << ", \"black_after\": " << m.black_after
                  << ", \"white_after\": " << m.white_after
                  << "}" << (i + 1 < history.size() ? "," : "") << "\n";
    }
    std::cout << "  ]\n";
    std::cout << "}\n";
    return 0;
}
