#include "engine.hpp"
#include "player.hpp"

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct OpeningSpec {
    const char* id;
    const char* name;
    int b1_idx;
    int w1_idx;
};

static const std::vector<OpeningSpec> kOpenings = {
    {"opening_01", "b0_w0", 0, 0},
    {"opening_02", "b0_w1", 0, 1},
    {"opening_03", "b0_w2", 0, 2},
    {"opening_04", "b1_w0", 1, 0},
    {"opening_05", "b1_w1", 1, 1},
    {"opening_06", "b2_w0", 2, 0},
    {"opening_07", "b2_w2", 2, 2},
    {"opening_08", "b3_w1", 3, 1},
};

static std::string sq_to_coord(int sq) {
    if (sq < 0) return "PASS";
    int r = sq / 8;
    int c = sq % 8;
    std::string s;
    s.push_back(static_cast<char>('A' + c));
    s.push_back(static_cast<char>('1' + r));
    return s;
}

static std::string render_board(const Engine& e) {
    std::string out;
    for (int r = 0; r < 8; ++r) {
        if (r > 0) out.push_back('\n');
        for (int c = 0; c < 8; ++c) {
            int sq = r * 8 + c;
            U64 mask = 1ULL << sq;
            if (e.pos.black_board & mask) out.push_back('B');
            else if (e.pos.white_board & mask) out.push_back('W');
            else out.push_back('.');
        }
    }
    return out;
}

static std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (char ch : s) {
        if (ch == '\n') out += "\\n";
        else if (ch == '"') out += "\\\"";
        else if (ch == '\\') out += "\\\\";
        else out.push_back(ch);
    }
    return out;
}

static std::vector<int> sorted_moves(int* move_list) {
    int n = move_list[0];
    std::vector<int> m;
    m.reserve(n);
    for (int i = 0; i < n; ++i) m.push_back(move_list[1 + i]);
    std::sort(m.begin(), m.end());
    return m;
}

int main(int argc, char** argv) {
    std::string opening_id;
    std::string agent_id;
    bool list_only = false;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--list") {
            list_only = true;
        } else if (a == "--opening" && i + 1 < argc) {
            opening_id = argv[++i];
        } else if (a == "--agent" && i + 1 < argc) {
            agent_id = argv[++i];
        }
    }

    if (list_only) {
        for (const auto& op : kOpenings) {
            std::cout << op.id << " " << op.name << "\n";
        }
        return 0;
    }

    const OpeningSpec* spec = nullptr;
    for (const auto& op : kOpenings) {
        if (opening_id == op.id) {
            spec = &op;
            break;
        }
    }
    if (!spec) {
        std::cerr << "Unknown opening: " << opening_id << "\n";
        return 2;
    }

    int black_depth = -1;
    if (agent_id == "baseline") {
        black_depth = 0;  // 1-ply greedy flip maximizer
    } else if (agent_id == "tas_solver") {
        black_depth = 6;  // 7-ply alpha-beta minimax solver
    } else {
        std::cerr << "Unknown agent: " << agent_id << "\n";
        return 2;
    }

    const int white_depth = 2;  // 3-ply deterministic opponent

    Engine engine;
    std::vector<std::string> actions;
    std::vector<std::string> opening_moves;
    std::string initial_board_str = render_board(engine);

    // Apply deterministic 2-ply opening
    int* bm0 = engine.generate_black_moves();
    auto b_sorted = sorted_moves(bm0);
    if (spec->b1_idx >= static_cast<int>(b_sorted.size())) {
        std::cerr << "Invalid b1_idx\n";
        return 3;
    }
    int sq_b1 = b_sorted[spec->b1_idx];
    engine.push_black_move(sq_b1);
    actions.push_back("B:" + sq_to_coord(sq_b1));
    opening_moves.push_back("B:" + sq_to_coord(sq_b1));

    int* wm0 = engine.generate_white_moves();
    auto w_sorted = sorted_moves(wm0);
    if (spec->w1_idx >= static_cast<int>(w_sorted.size())) {
        std::cerr << "Invalid w1_idx\n";
        return 3;
    }
    int sq_w1 = w_sorted[spec->w1_idx];
    engine.push_white_move(sq_w1);
    actions.push_back("W:" + sq_to_coord(sq_w1));
    opening_moves.push_back("W:" + sq_to_coord(sq_w1));

    std::string post_opening_board = render_board(engine);

    Minimax black_player(BLACK, &engine, black_depth);
    Minimax white_player(WHITE, &engine, white_depth);

    auto t0 = std::chrono::steady_clock::now();

    int turn = BLACK;
    int consecutive_passes = 0;
    int black_passes = 0;
    int white_passes = 0;
    int max_plies = 128;

    for (int ply = 0; ply < max_plies; ++ply) {
        if (turn == BLACK) {
            int* mlist = engine.generate_black_moves();
            int mv = -1;
            if (mlist[0] > 0) {
                mv = black_player.move(mlist);
            }
            engine.push_black_move(mv);
            actions.push_back("B:" + sq_to_coord(mv));
            if (mv < 0) {
                consecutive_passes++;
                black_passes++;
            } else {
                consecutive_passes = 0;
            }
            turn = WHITE;
        } else {
            int* mlist = engine.generate_white_moves();
            int mv = -1;
            if (mlist[0] > 0) {
                mv = white_player.move(mlist);
            }
            engine.push_white_move(mv);
            actions.push_back("W:" + sq_to_coord(mv));
            if (mv < 0) {
                consecutive_passes++;
                white_passes++;
            } else {
                consecutive_passes = 0;
            }
            turn = BLACK;
        }

        if (consecutive_passes >= 2) break;
        if ((engine.pos.black_board | engine.pos.white_board) == ~0ULL) break;
    }

    auto t1 = std::chrono::steady_clock::now();
    long long elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    int black_discs = __builtin_popcountll(engine.pos.black_board);
    int white_discs = __builtin_popcountll(engine.pos.white_board);
    int disc_margin = black_discs - white_discs;
    int score_wb = engine.score_board();
    int winner_code = engine.get_winner();  // 0=BLACK, 1=WHITE, 2=DRAW
    bool solved = (black_discs > white_discs);
    std::string winner_str = (winner_code == 0) ? "BLACK" : ((winner_code == 1) ? "WHITE" : "DRAW");
    std::string final_board_str = render_board(engine);

    std::cout << "{";
    std::cout << "\"opening_id\":\"" << spec->id << "\",";
    std::cout << "\"opening_name\":\"" << spec->name << "\",";
    std::cout << "\"agent_id\":\"" << agent_id << "\",";
    std::cout << "\"black_depth\":" << black_depth << ",";
    std::cout << "\"white_depth\":" << white_depth << ",";
    std::cout << "\"black_discs\":" << black_discs << ",";
    std::cout << "\"white_discs\":" << white_discs << ",";
    std::cout << "\"disc_margin\":" << disc_margin << ",";
    std::cout << "\"engine_score_white_minus_black\":" << score_wb << ",";
    std::cout << "\"winner\":\"" << winner_str << "\",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"total_plies\":" << actions.size() << ",";
    std::cout << "\"black_passes\":" << black_passes << ",";
    std::cout << "\"white_passes\":" << white_passes << ",";
    std::cout << "\"elapsed_us\":" << elapsed_us << ",";
    std::cout << "\"initial_board_str\":\"" << json_escape(initial_board_str) << "\",";
    std::cout << "\"post_opening_board_str\":\"" << json_escape(post_opening_board) << "\",";
    std::cout << "\"final_board_str\":\"" << json_escape(final_board_str) << "\",";

    std::cout << "\"opening_moves\":[";
    for (size_t i = 0; i < opening_moves.size(); ++i) {
        if (i > 0) std::cout << ",";
        std::cout << "\"" << opening_moves[i] << "\"";
    }
    std::cout << "],";

    std::cout << "\"actions\":[";
    for (size_t i = 0; i < actions.size(); ++i) {
        if (i > 0) std::cout << ",";
        std::cout << "\"" << actions[i] << "\"";
    }
    std::cout << "]";
    std::cout << "}\n";

    return 0;
}
