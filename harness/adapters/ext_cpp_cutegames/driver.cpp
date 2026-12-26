#include <algorithm>
#include <cstdint>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <vector>

#include "games/ataxx.hpp"

namespace {

using libataxx::Move;
using libataxx::Position;
using libataxx::Result;
using libataxx::Side;

constexpr int kInf = 1000000;
constexpr int kMaxPlies = 200;

std::string json_escape(const std::string &s) {
    std::string out;
    out.reserve(s.size() + 4);
    for (char c : s) {
        if (c == '"' || c == '\\') {
            out.push_back('\\');
            out.push_back(c);
        } else {
            out.push_back(c);
        }
    }
    return out;
}

std::string hex64(std::uint64_t v) {
    static constexpr char kHex[] = "0123456789abcdef";
    std::string s(16, '0');
    for (int i = 15; i >= 0; --i) {
        s[i] = kHex[v & 0xFU];
        v >>= 4;
    }
    return s;
}

std::vector<Move> sorted_legal_moves(const Position &pos) {
    auto moves = pos.legal_moves();
    std::sort(moves.begin(), moves.end(), [](const Move &a, const Move &b) {
        return static_cast<std::string>(a) < static_cast<std::string>(b);
    });
    return moves;
}

std::vector<Move> ordered_search_moves(const Position &pos) {
    auto moves = pos.legal_moves();
    std::sort(moves.begin(), moves.end(), [&](const Move &a, const Move &b) {
        const int ca = (a == Move::nullmove()) ? -1 : pos.count_captures(a);
        const int cb = (b == Move::nullmove()) ? -1 : pos.count_captures(b);
        if (ca != cb) return ca > cb;
        const int sa = a.is_single() ? 1 : 0;
        const int sb = b.is_single() ? 1 : 0;
        if (sa != sb) return sa > sb;
        return static_cast<std::string>(a) < static_cast<std::string>(b);
    });
    return moves;
}

int evaluate(const Position &pos) {
    if (pos.is_gameover()) {
        const auto res = pos.get_result();
        const int diff = pos.get_score();  // black - white
        int score = 0;
        if (res == Result::BlackWin) score = 10000 + diff * 100;
        else if (res == Result::WhiteWin) score = -10000 + diff * 100;
        return (pos.get_turn() == Side::Black) ? score : -score;
    }

    const int black_cnt = pos.get_black().count();
    const int white_cnt = pos.get_white().count();
    const int material = (black_cnt - white_cnt) * 100;

    // Single-step mobility proxy (empty squares adjacent to pieces)
    const auto empty = pos.get_empty();
    const int b_mob = (pos.get_black().singles() & empty).count();
    const int w_mob = (pos.get_white().singles() & empty).count();
    const int mobility = (b_mob - w_mob) * 6;

    // Reachable territory proxy
    const int b_reach = (pos.get_black().doubles() & empty).count();
    const int w_reach = (pos.get_white().doubles() & empty).count();
    const int reach = (b_reach - w_reach) * 2;

    const int score = material + mobility + reach;
    return (pos.get_turn() == Side::Black) ? score : -score;
}

int negamax(const Position &pos, int depth, int alpha, int beta, std::uint64_t &nodes) {
    ++nodes;
    if (depth == 0 || pos.is_gameover()) {
        return evaluate(pos);
    }
    const auto moves = ordered_search_moves(pos);
    if (moves.empty()) {
        return evaluate(pos);
    }
    int best = -kInf;
    for (const auto &mv : moves) {
        auto next = pos;
        next.makemove(mv);
        const int val = -negamax(next, depth - 1, -beta, -alpha, nodes);
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (alpha >= beta) break;
    }
    return best;
}

Move pick_baseline_black(const Position &pos, std::uint64_t &nodes) {
    const auto moves = sorted_legal_moves(pos);
    nodes += static_cast<std::uint64_t>(moves.size());
    return moves.front();
}

Move pick_tas_black(const Position &pos, int depth, std::uint64_t &nodes) {
    const auto moves = ordered_search_moves(pos);
    int best_val = -kInf;
    Move best_mv = moves.front();
    int alpha = -kInf;
    const int beta = kInf;
    for (const auto &mv : moves) {
        auto next = pos;
        next.makemove(mv);
        const int val = -negamax(next, depth - 1, -beta, -alpha, nodes);
        if (val > best_val ||
            (val == best_val &&
             static_cast<std::string>(mv) < static_cast<std::string>(best_mv))) {
            best_val = val;
            best_mv = mv;
        }
        if (val > alpha) alpha = val;
    }
    return best_mv;
}

Move pick_opponent_white(const Position &pos, std::uint64_t &nodes) {
    // Fixed deterministic 1-ply material-maximizing greedy White opponent.
    const auto moves = sorted_legal_moves(pos);
    int best_score = -kInf;
    Move best_mv = moves.front();
    for (const auto &mv : moves) {
        ++nodes;
        auto next = pos;
        next.makemove(mv);
        // White wants (white - black) maximized, with clone bonus tie-break.
        const int mat = next.get_white().count() - next.get_black().count();
        const int sc = mat * 10 + (mv.is_single() ? 1 : 0);
        if (sc > best_score) {
            best_score = sc;
            best_mv = mv;
        }
    }
    return best_mv;
}

}  // namespace

int main(int argc, char **argv) {
    if (argc < 3) {
        std::cerr << "usage: " << argv[0] << " <fen> <baseline|tas_solver> [depth]\n";
        return 2;
    }
    const std::string fen = argv[1];
    const std::string policy = argv[2];
    const int depth = (argc >= 4) ? std::stoi(argv[3]) : 3;

    if (policy != "baseline" && policy != "tas_solver") {
        std::cerr << "invalid policy: " << policy << "\n";
        return 2;
    }

    // Use upstream kz04px/cutegames AtaxxGame wrapper as authoritative state referee.
    AtaxxGame game(fen);
    Position pos(fen);

    std::vector<std::string> actions;
    std::vector<std::string> state_hashes;
    std::vector<int> score_trace;
    std::uint64_t total_nodes = 0;

    int ply = 0;
    while (!game.is_gameover(nullptr) && ply < kMaxPlies) {
        const bool is_black = game.is_p1_turn(nullptr);
        Move chosen = Move::nomove();
        if (is_black) {
            if (policy == "baseline") {
                chosen = pick_baseline_black(pos, total_nodes);
            } else {
                chosen = pick_tas_black(pos, depth, total_nodes);
            }
        } else {
            chosen = pick_opponent_white(pos, total_nodes);
        }
        const std::string uai = static_cast<std::string>(chosen);
        game.makemove(uai);
        pos.makemove(chosen);

        actions.push_back(uai);
        state_hashes.push_back(hex64(pos.get_hash()));
        score_trace.push_back(pos.get_score());
        ++ply;
    }

    const std::string result = game.get_result(nullptr);
    const int black_pieces = pos.get_black().count();
    const int white_pieces = pos.get_white().count();
    const int final_piece_diff = black_pieces - white_pieces;
    const bool solved = (result == "p1win");

    std::cout << "{";
    std::cout << "\"start_fen\":\"" << json_escape(fen) << "\",";
    std::cout << "\"final_fen\":\"" << json_escape(pos.get_fen()) << "\",";
    std::cout << "\"policy\":\"" << json_escape(policy) << "\",";
    std::cout << "\"search_depth\":" << (policy == "tas_solver" ? depth : 0) << ",";
    std::cout << "\"plies\":" << ply << ",";
    std::cout << "\"result\":\"" << json_escape(result) << "\",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"black_pieces\":" << black_pieces << ",";
    std::cout << "\"white_pieces\":" << white_pieces << ",";
    std::cout << "\"final_piece_diff\":" << final_piece_diff << ",";
    std::cout << "\"nodes_searched\":" << total_nodes << ",";
    std::cout << "\"final_state_hex\":\"" << hex64(pos.get_hash()) << "\",";
    std::cout << "\"actions\":[";
    for (std::size_t i = 0; i < actions.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << "\"" << json_escape(actions[i]) << "\"";
    }
    std::cout << "],";
    std::cout << "\"state_hashes\":[";
    for (std::size_t i = 0; i < state_hashes.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << "\"" << state_hashes[i] << "\"";
    }
    std::cout << "],";
    std::cout << "\"score_trace\":[";
    for (std::size_t i = 0; i < score_trace.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << score_trace[i];
    }
    std::cout << "]";
    std::cout << "}\n";
    return 0;
}
