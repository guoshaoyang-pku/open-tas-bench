#include <chrono>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "chess-lib.hpp"

namespace {

std::string to_hex64(uint64_t v) {
    std::ostringstream oss;
    oss << std::hex << std::setfill('0') << std::setw(16) << v;
    return oss.str();
}

std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 2);
    for (char c : s) {
        if (c == '\\' || c == '"') {
            out.push_back('\\');
            out.push_back(c);
        } else {
            out.push_back(c);
        }
    }
    return out;
}

int side_material(const chess::Board& board, uint8_t color) {
    using bitboard_operations::count_1;
    int m = 0;
    m += static_cast<int>(count_1(board.piece_bitboards[color][chess::Pawn])) * 1;
    m += static_cast<int>(count_1(board.piece_bitboards[color][chess::Knight])) * 3;
    m += static_cast<int>(count_1(board.piece_bitboards[color][chess::Bishop])) * 3;
    m += static_cast<int>(count_1(board.piece_bitboards[color][chess::Rook])) * 5;
    m += static_cast<int>(count_1(board.piece_bitboards[color][chess::Queen])) * 9;
    return m;
}

int material_diff_white(const chess::Board& board) {
    return side_material(board, chess::White) - side_material(board, chess::Black);
}

}  // namespace

int main(int argc, char** argv) {
    if (argc < 3) {
        std::cerr << "Usage: " << argv[0] << " <fen> <policy:baseline|tas_solver> [tas_depth=4] [opp_depth=2] [max_plies=80]\n";
        return 1;
    }

    const std::string start_fen = argv[1];
    const std::string policy = argv[2];
    const int tas_depth = (argc >= 4) ? std::stoi(argv[3]) : 4;
    const int opp_depth = (argc >= 5) ? std::stoi(argv[4]) : 2;
    const int max_plies = (argc >= 6) ? std::stoi(argv[5]) : 80;

    if (policy != "baseline" && policy != "tas_solver") {
        std::cerr << "Unknown policy: " << policy << "\n";
        return 1;
    }

    const int white_depth = (policy == "baseline") ? 1 : tas_depth;
    chess::Board board(start_fen);
    chess::engine::AI white_ai(1, white_depth, (policy == "baseline") ? 4 : 16);
    chess::engine::AI black_ai(1, opp_depth, 8);

    std::vector<std::string> actions;
    std::vector<std::string> state_hashes;
    std::vector<int> score_trace;
    uint64_t total_nodes_white = 0;
    uint64_t total_nodes_black = 0;

    std::string result = "max_plies";

    for (int ply = 0; ply < max_plies; ++ply) {
        board.get_legal_moves();
        if (board.legal_moves.size() == 0) {
            if (board.is_check()) {
                result = board.white_turn ? "black_win" : "white_win";
            } else {
                result = "stalemate";
            }
            break;
        }
        if (board.is_draw()) {
            result = "draw";
            break;
        }

        std::string mv;
        if (board.white_turn) {
            mv = white_ai.search(board);
            total_nodes_white += white_ai.nodes_searched;
        } else {
            mv = black_ai.search(board);
            total_nodes_black += black_ai.nodes_searched;
        }

        if (mv.empty()) {
            if (board.is_check()) {
                result = board.white_turn ? "black_win" : "white_win";
            } else {
                result = "stalemate";
            }
            break;
        }

        board.get_legal_moves();
        board.move(mv);
        actions.push_back(mv);
        state_hashes.push_back(to_hex64(board.current_hash));
        score_trace.push_back(material_diff_white(board));
    }

    if (result == "max_plies") {
        board.get_legal_moves();
        if (board.legal_moves.size() == 0) {
            result = board.is_check() ? (board.white_turn ? "black_win" : "white_win") : "stalemate";
        } else if (board.is_draw()) {
            result = "draw";
        }
    }

    const int white_mat = side_material(board, chess::White);
    const int black_mat = side_material(board, chess::Black);
    const int final_mat_diff = white_mat - black_mat;
    const int eval_cp = chess::engine::evaluate_position(board, chess::White);
    const bool solved = (result == "white_win") || (result == "max_plies" && final_mat_diff > 0);

    std::cout << "{";
    std::cout << "\"start_fen\":\"" << json_escape(start_fen) << "\",";
    std::cout << "\"final_fen\":\"" << json_escape(board.to_fen()) << "\",";
    std::cout << "\"policy\":\"" << json_escape(policy) << "\",";
    std::cout << "\"white_depth\":" << white_depth << ",";
    std::cout << "\"black_depth\":" << opp_depth << ",";
    std::cout << "\"max_plies\":" << max_plies << ",";
    std::cout << "\"result\":\"" << result << "\",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"white_material\":" << white_mat << ",";
    std::cout << "\"black_material\":" << black_mat << ",";
    std::cout << "\"final_material_diff\":" << final_mat_diff << ",";
    std::cout << "\"final_eval_cp\":" << eval_cp << ",";
    std::cout << "\"plies\":" << actions.size() << ",";
    std::cout << "\"nodes_searched_white\":" << total_nodes_white << ",";
    std::cout << "\"nodes_searched_black\":" << total_nodes_black << ",";
    std::cout << "\"final_state_hex\":\"" << to_hex64(board.current_hash) << "\",";

    std::cout << "\"actions\":[";
    for (size_t i = 0; i < actions.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << "\"" << json_escape(actions[i]) << "\"";
    }
    std::cout << "],";

    std::cout << "\"state_hashes\":[";
    for (size_t i = 0; i < state_hashes.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << "\"" << state_hashes[i] << "\"";
    }
    std::cout << "],";

    std::cout << "\"score_trace\":[";
    for (size_t i = 0; i < score_trace.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << score_trace[i];
    }
    std::cout << "]";

    std::cout << "}\n";
    return 0;
}
