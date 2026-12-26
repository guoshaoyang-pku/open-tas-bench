#include "board.hpp"
#include "position.hpp"
#include "search.hpp"
#include "state.hpp"

#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

std::string board_string(const catchup::GameState& st) {
    std::string out;
    out.reserve(catchup::NUM_CELLS);
    for (int i = 0; i < catchup::NUM_CELLS; ++i) {
        if (st.colour[i] == catchup::WHITE_STONE) {
            out.push_back('W');
        } else if (st.colour[i] == catchup::BLACK_STONE) {
            out.push_back('B');
        } else {
            out.push_back('.');
        }
    }
    return out;
}

std::string format_turn(int player, const std::vector<int>& turn) {
    std::string s = (player == catchup::WHITE) ? "W:" : "B:";
    for (std::size_t i = 0; i < turn.size(); ++i) {
        if (i > 0) s.push_back('+');
        s += catchup::CELL_NAMES[turn[i]];
    }
    return s;
}

std::string json_int_array(const std::vector<int>& vals) {
    std::ostringstream oss;
    oss << "[";
    for (std::size_t i = 0; i < vals.size(); ++i) {
        if (i > 0) oss << ",";
        oss << vals[i];
    }
    oss << "]";
    return oss.str();
}

std::string json_str_array(const std::vector<std::string>& vals) {
    std::ostringstream oss;
    oss << "[";
    for (std::size_t i = 0; i < vals.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "\"" << vals[i] << "\"";
    }
    oss << "]";
    return oss.str();
}

void configure_engine(catchup::Engine& eng, int max_depth) {
    eng.max_depth = max_depth;
    eng.use_opening_book = false;
    eng.use_stable_stop = false;
    eng.move_wall = 0.0;
    eng.new_game();
}

}  // namespace

int main(int argc, char** argv) {
    std::uint32_t seed = 101;
    int stones = 20;
    std::string policy_name = "baseline_depth1";
    int policy_depth = 1;
    int opp_depth = 3;
    int tt_bits = 16;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--seed" && i + 1 < argc) {
            seed = static_cast<std::uint32_t>(std::stoul(argv[++i]));
        } else if (arg == "--stones" && i + 1 < argc) {
            stones = std::stoi(argv[++i]);
        } else if (arg == "--policy" && i + 1 < argc) {
            policy_name = argv[++i];
        } else if (arg == "--policy-depth" && i + 1 < argc) {
            policy_depth = std::stoi(argv[++i]);
        } else if (arg == "--opp-depth" && i + 1 < argc) {
            opp_depth = std::stoi(argv[++i]);
        } else if (arg == "--tt-bits" && i + 1 < argc) {
            tt_bits = std::stoi(argv[++i]);
        } else {
            std::cerr << "Unknown argument: " << arg << "\n";
            return 2;
        }
    }

    auto t0 = std::chrono::steady_clock::now();

    catchup::GameState st = catchup::random_position(seed, stones, true);
    int tas_player = st.to_move;
    int opp_player = 1 - tas_player;
    int initial_empty = st.empty_count;
    std::string init_board = board_string(st);

    catchup::Engine policy_eng(true, true, true, true, true, true, false, policy_depth);
    policy_eng.tt_bits = tt_bits;
    policy_eng.tt_buckets = 1 << tt_bits;
    policy_eng.tt_mask = policy_eng.tt_buckets - 1;
    policy_eng.tt_d.assign(policy_eng.tt_buckets, {});
    policy_eng.tt_a.assign(policy_eng.tt_buckets, {});
    policy_eng.tt_locks.resize(policy_eng.tt_buckets);
    configure_engine(policy_eng, policy_depth);

    catchup::Engine opp_eng(true, true, true, true, true, true, false, opp_depth);
    opp_eng.tt_bits = tt_bits;
    opp_eng.tt_buckets = 1 << tt_bits;
    opp_eng.tt_mask = opp_eng.tt_buckets - 1;
    opp_eng.tt_d.assign(opp_eng.tt_buckets, {});
    opp_eng.tt_a.assign(opp_eng.tt_buckets, {});
    opp_eng.tt_locks.resize(opp_eng.tt_buckets);
    configure_engine(opp_eng, opp_depth);

    std::vector<std::string> actions;
    int policy_turns = 0;
    int total_turns = 0;
    long long policy_nodes = 0;
    long long opp_nodes = 0;
    int max_completed_depth = 0;

    while (!st.is_over()) {
        int mover = st.to_move;
        auto& eng = (mover == tas_player) ? policy_eng : opp_eng;
        auto [turn, stats] = eng.find_turn(st, 3600.0);
        if (turn.empty()) {
            std::cerr << "Engine returned empty turn\n";
            return 3;
        }
        actions.push_back(format_turn(mover, turn));
        st.play_turn(turn);
        ++total_turns;
        if (mover == tas_player) {
            ++policy_turns;
            policy_nodes += stats.nodes;
            if (stats.completed > max_completed_depth) {
                max_completed_depth = stats.completed;
            }
        } else {
            opp_nodes += stats.nodes;
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    long long elapsed_us =
        std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    int cmp = st.compare_final();
    int term = st.terminal_score(tas_player);
    bool solved = (term > 0);
    std::string winner = (cmp == 0) ? "Draw" : ((cmp > 0) ? "White" : "Black");

    int policy_largest = st.largest[tas_player];
    int opp_largest = st.largest[opp_player];
    int largest_margin = policy_largest - opp_largest;
    std::vector<int> policy_groups = st.group_sizes(tas_player);
    std::vector<int> opp_groups = st.group_sizes(opp_player);

    std::cout << "{"
              << "\"seed\":" << seed
              << ",\"stones\":" << stones
              << ",\"policy\":\"" << policy_name << "\""
              << ",\"policy_depth\":" << policy_depth
              << ",\"opp_depth\":" << opp_depth
              << ",\"tas_player\":\"" << catchup::COLOUR_NAMES[tas_player] << "\""
              << ",\"winner\":\"" << winner << "\""
              << ",\"solved\":" << (solved ? "true" : "false")
              << ",\"compare_final\":" << cmp
              << ",\"terminal_score\":" << term
              << ",\"policy_largest\":" << policy_largest
              << ",\"opp_largest\":" << opp_largest
              << ",\"largest_margin\":" << largest_margin
              << ",\"policy_groups\":" << json_int_array(policy_groups)
              << ",\"opp_groups\":" << json_int_array(opp_groups)
              << ",\"policy_turns\":" << policy_turns
              << ",\"total_turns\":" << total_turns
              << ",\"policy_nodes\":" << policy_nodes
              << ",\"opp_nodes\":" << opp_nodes
              << ",\"max_completed_depth\":" << max_completed_depth
              << ",\"initial_empty\":" << initial_empty
              << ",\"initial_board\":\"" << init_board << "\""
              << ",\"final_board\":\"" << board_string(st) << "\""
              << ",\"zobrist\":" << st.zobrist
              << ",\"actions\":" << json_str_array(actions)
              << ",\"elapsed_us\":" << elapsed_us
              << "}\n";
    return 0;
}
