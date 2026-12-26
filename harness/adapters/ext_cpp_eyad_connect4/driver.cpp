#include <chrono>
#include <cstdio>
#include <ctime>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "src/ai.h"
#include "src/board.h"
#include "src/wincheck.h"

// Link with -Wl,--wrap=time so upstream initZobrist() seeds deterministically
// without modifying a single line of upstream source.
extern "C" time_t __wrap_time(time_t* t) {
    constexpr time_t kFixedTime = 1700000000;
    if (t != nullptr) {
        *t = kFixedTime;
    }
    return kFixedTime;
}

struct Opening {
    const char* id;
    const char* seq;
    const char* desc;
};

static const Opening kOpenings[] = {
    {"open_01_empty", "", "Empty 7x6 board standard start"},
    {"open_02_center_duel", "33", "Center column stacked duel (3,3)"},
    {"open_03_off_center", "3242", "Off-center tension (3,2,4,2)"},
    {"open_04_left_wing", "1231", "Left-wing attack setup (1,2,3,1)"},
    {"open_05_right_wing", "5435", "Right-wing attack setup (5,4,3,5)"},
    {"open_06_diag_weave", "2343", "Diagonal weave center-bias (2,3,4,3)"},
    {"open_07_wide_flanks", "0615", "Wide flanks edge opening (0,6,1,5)"},
    {"open_08_mid_stack", "3324", "Center stack with wing pressure (3,3,2,4)"},
};

static const Opening* findOpening(const std::string& id) {
    for (const auto& op : kOpenings) {
        if (id == op.id) return &op;
    }
    return nullptr;
}

static std::string serializeBoard(const Board& board) {
    std::string out;
    for (int r = 0; r < ROWS; r++) {
        if (r > 0) out.push_back('/');
        for (int c = 0; c < COLS; c++) {
            int cell = board[r][c];
            out.push_back(cell == PLAYER1 ? 'R' : (cell == PLAYER2 ? 'Y' : '.'));
        }
    }
    return out;
}

static std::string jsonEscape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 4);
    for (char ch : s) {
        if (ch == '\\' || ch == '"') {
            out.push_back('\\');
            out.push_back(ch);
        } else {
            out.push_back(ch);
        }
    }
    return out;
}

static int getBestMoveQuiet(const Board& board, int player, int depth) {
    std::ostringstream sink;
    std::streambuf* prev = std::cout.rdbuf(sink.rdbuf());
    int col = getBestMove(board, player, depth);
    std::cout.rdbuf(prev);
    return col;
}

int main(int argc, char** argv) {
    if (argc < 4) {
        std::fprintf(stderr, "Usage: %s <opening_id> <agent_depth> <opp_depth>\n", argv[0]);
        return 2;
    }
    std::string opening_id = argv[1];
    int agent_depth = std::stoi(argv[2]);
    int opp_depth = std::stoi(argv[3]);

    const Opening* op = findOpening(opening_id);
    if (!op) {
        std::fprintf(stderr, "Unknown opening_id: %s\n", opening_id.c_str());
        return 2;
    }

    initZobrist();

    Board board = createBoard();
    std::vector<int> actions;
    std::vector<int> move_players;
    int current_player = PLAYER1;
    int opening_plies = 0;

    for (const char* p = op->seq; *p != '\0'; ++p) {
        int col = *p - '0';
        if (!isValidMove(board, col)) {
            std::fprintf(stderr, "Invalid opening move %d in %s\n", col, op->id);
            return 3;
        }
        dropDisc(board, col, current_player);
        actions.push_back(col);
        move_players.push_back(current_player);
        opening_plies++;
        current_player = (current_player == PLAYER1) ? PLAYER2 : PLAYER1;
    }

    auto t0 = std::chrono::steady_clock::now();
    int winner = 0;

    while (!isBoardFull(board)) {
        if (checkWin(board, PLAYER1)) {
            winner = PLAYER1;
            break;
        }
        if (checkWin(board, PLAYER2)) {
            winner = PLAYER2;
            break;
        }
        int depth = (current_player == PLAYER1) ? agent_depth : opp_depth;
        int col = getBestMoveQuiet(board, current_player, depth);
        if (!isValidMove(board, col)) {
            auto valid = getValidMoves(board);
            if (valid.empty()) break;
            col = valid[0];
        }
        dropDisc(board, col, current_player);
        actions.push_back(col);
        move_players.push_back(current_player);

        if (checkWin(board, current_player)) {
            winner = current_player;
            break;
        }
        current_player = (current_player == PLAYER1) ? PLAYER2 : PLAYER1;
    }

    auto t1 = std::chrono::steady_clock::now();
    double solve_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

    int final_score = (winner == PLAYER1) ? 1 : (winner == PLAYER2 ? -1 : 0);
    const char* outcome = (winner == PLAYER1) ? "win" : (winner == PLAYER2 ? "loss" : "draw");
    bool solved = (winner == PLAYER1);

    std::string board_str = serializeBoard(board);
    std::string actions_json = "[";
    for (size_t i = 0; i < actions.size(); i++) {
        if (i > 0) actions_json += ",";
        actions_json += std::to_string(actions[i]);
    }
    actions_json += "]";

    std::string players_json = "[";
    for (size_t i = 0; i < move_players.size(); i++) {
        if (i > 0) players_json += ",";
        players_json += std::to_string(move_players[i]);
    }
    players_json += "]";

    std::printf(
        "{\"pos_id\":\"%s\",\"pos_desc\":\"%s\",\"opening_seq\":\"%s\","
        "\"opening_plies\":%d,\"board_width\":%d,\"board_height\":%d,"
        "\"agent_depth\":%d,\"opp_depth\":%d,\"winner\":%d,\"outcome\":\"%s\","
        "\"solved\":%s,\"final_score\":%d,\"frames_or_moves\":%zu,"
        "\"actions\":%s,\"move_players\":%s,\"final_board\":\"%s\","
        "\"solve_ms\":%.3f}\n",
        jsonEscape(op->id).c_str(),
        jsonEscape(op->desc).c_str(),
        jsonEscape(op->seq).c_str(),
        opening_plies,
        COLS,
        ROWS,
        agent_depth,
        opp_depth,
        winner,
        outcome,
        solved ? "true" : "false",
        final_score,
        actions.size(),
        actions_json.c_str(),
        players_json.c_str(),
        jsonEscape(board_str).c_str(),
        solve_ms
    );
    return 0;
}
