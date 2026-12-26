#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include <iostream>
#include <sstream>

#include "stdafx.h"
#include "config.h"
#include "point.h"
#include "points.h"
#include "PointsFactory.h"
#include "gameMap.h"
#include "game.h"
#include "gameResult.h"
#include "winChecker.h"
#include "pattern.h"
#include "patternRecorder.h"
#include "score.h"
#include "analyzer.h"
#include "counter.h"
#include "levelProcessor.h"

extern int boardSize;
extern int searchLevel;
extern int comboLevel;
extern int timeOut;
extern int comboTimeOut;
extern bool debugEnable;
extern bool piskvorkMessageEnable;

struct Stone {
    int r;
    int c;
    int color; // 1=BLACK (agent), 2=WHITE (opponent)
};

struct PositionSpec {
    const char* id;
    const char* description;
    std::vector<Stone> stones;
};

static const std::vector<PositionSpec>& get_positions() {
    static const std::vector<PositionSpec> positions = {
        {
            "pos01_tengen_open",
            "Classic diagonal tengen opening: (7,7)B, (8,8)W",
            {{7,7,BLACK}, {8,8,WHITE}}
        },
        {
            "pos02_direct_diagonal",
            "Direct diagonal exchange: (7,7)B, (6,6)W, (8,6)B, (6,8)W",
            {{7,7,BLACK}, {6,6,WHITE}, {8,6,BLACK}, {6,8,WHITE}}
        },
        {
            "pos03_indirect_knight",
            "Knight-move opening: (7,7)B, (6,8)W, (9,8)B, (8,6)W",
            {{7,7,BLACK}, {6,8,WHITE}, {9,8,BLACK}, {8,6,WHITE}}
        },
        {
            "pos04_center_cross",
            "Center cross tension: (7,7)B, (7,6)W, (6,7)B, (8,7)W",
            {{7,7,BLACK}, {7,6,WHITE}, {6,7,BLACK}, {8,7,WHITE}}
        },
        {
            "pos05_edge_pressure",
            "Off-center quadrant duel: (4,4)B, (5,5)W, (4,5)B, (5,4)W",
            {{4,4,BLACK}, {5,5,WHITE}, {4,5,BLACK}, {5,4,WHITE}}
        },
        {
            "pos06_split_threat",
            "Split 6-stone central skirmish",
            {{7,7,BLACK}, {7,8,WHITE}, {9,7,BLACK}, {6,6,WHITE}, {8,9,BLACK}, {8,8,WHITE}}
        },
        {
            "pos07_offset_duel",
            "Offset parallel pair: (5,9)B, (6,9)W, (6,8)B, (5,8)W",
            {{5,9,BLACK}, {6,9,WHITE}, {6,8,BLACK}, {5,8,WHITE}}
        },
        {
            "pos08_tactical_midgame",
            "Balanced 8-stone tactical midgame",
            {{7,7,BLACK}, {7,8,WHITE}, {6,8,BLACK}, {8,7,WHITE}, {6,7,BLACK}, {5,7,WHITE}, {8,6,BLACK}, {7,6,WHITE}}
        }
    };
    return positions;
}

static Color** alloc_board(int sz) {
    Color** b = new Color*[sz];
    for (int i = 0; i < sz; ++i) {
        b[i] = new Color[sz];
        std::memset(b[i], 0, sizeof(Color) * sz);
    }
    return b;
}

static void free_board(Color** b, int sz) {
    for (int i = 0; i < sz; ++i) delete[] b[i];
    delete[] b;
}

static point pick_greedy_1ply(Color color, Color** board, int& out_score, int& out_nodes) {
    initPattern();
    clearPatternRecord();
    initGameMap(board);

    points* neighbors = PointsFactory::createPointNeighborPoints(0, 0);
    fillNeighbor(neighbors);

    if (neighbors->count == 0) {
        out_score = 0;
        out_nodes = 1;
        return point(boardSize / 2, boardSize / 2);
    }

    // Immediate winning move check first (row-major deterministic tie-break)
    int best_x = neighbors->list[0].x;
    int best_y = neighbors->list[0].y;
    int best_val = MIN_VALUE * 2;
    int nodes = 0;

    for (int i = 0; i < neighbors->count; ++i) {
        int x = neighbors->list[i].x;
        int y = neighbors->list[i].y;
        if (board[x][y] != 0) continue;
        nodes++;
        move(x, y, color);
        if (win(board) == color) {
            undoMove(x, y, color);
            out_score = MAX_VALUE;
            out_nodes = nodes;
            return point(x, y);
        }
        int val = getScoreValue(color, color);
        undoMove(x, y, color);
        if (val > best_val || (val == best_val && (x < best_x || (x == best_x && y < best_y)))) {
            best_val = val;
            best_x = x;
            best_y = y;
        }
    }

    out_score = best_val;
    out_nodes = nodes;
    return point(best_x, best_y);
}

static point fallback_empty(Color** board) {
    for (int r = 0; r < boardSize; ++r)
        for (int c = 0; c < boardSize; ++c)
            if (board[r][c] == 0) return point(r, c);
    return point(-1, -1);
}

static point choose_move(const std::string& policy, Color color, Color** board, int& out_score, int& out_nodes) {
    if (policy == "greedy_1ply") {
        return pick_greedy_1ply(color, board, out_score, out_nodes);
    } else if (policy == "ab2_novcf") {
        searchLevel = 2;
        comboLevel = 0;
        timeOut = 1000000000;
        comboTimeOut = 1000000000;
        gameResult res = search(color, board);
        out_score = res.value;
        out_nodes = res.node;
        if (res.result.x >= 0 && res.result.x < boardSize && res.result.y >= 0 && res.result.y < boardSize && board[res.result.x][res.result.y] == 0) {
            return res.result;
        }
        return fallback_empty(board);
    } else if (policy == "ab4_vcf5") {
        searchLevel = 4;
        comboLevel = 5;
        timeOut = 1000000000;
        comboTimeOut = 1000000000;
        gameResult res = search(color, board);
        out_score = res.value;
        out_nodes = res.node;
        if (res.result.x >= 0 && res.result.x < boardSize && res.result.y >= 0 && res.result.y < boardSize && board[res.result.x][res.result.y] == 0) {
            return res.result;
        }
        return fallback_empty(board);
    } else if (policy == "ab4_vcf7") {
        searchLevel = 4;
        comboLevel = 7;
        timeOut = 1000000000;
        comboTimeOut = 1000000000;
        gameResult res = search(color, board);
        out_score = res.value;
        out_nodes = res.node;
        if (res.result.x >= 0 && res.result.x < boardSize && res.result.y >= 0 && res.result.y < boardSize && board[res.result.x][res.result.y] == 0) {
            return res.result;
        }
        return fallback_empty(board);
    } else if (policy == "ab2_vcf3") {
        searchLevel = 2;
        comboLevel = 3;
        timeOut = 1000000000;
        comboTimeOut = 1000000000;
        gameResult res = search(color, board);
        out_score = res.value;
        out_nodes = res.node;
        if (res.result.x >= 0 && res.result.x < boardSize && res.result.y >= 0 && res.result.y < boardSize && board[res.result.x][res.result.y] == 0) {
            return res.result;
        }
        return fallback_empty(board);
    }
    std::fprintf(stderr, "Unknown policy: %s\n", policy.c_str());
    std::exit(2);
}

static std::string board_to_string(Color** board) {
    std::string s;
    s.reserve(boardSize * boardSize);
    for (int r = 0; r < boardSize; ++r) {
        for (int c = 0; c < boardSize; ++c) {
            s.push_back(static_cast<char>('0' + board[r][c]));
        }
    }
    return s;
}

int main(int argc, char** argv) {
    if (argc < 4) {
        std::fprintf(stderr, "Usage: %s <pos_id> <agent_policy> <opp_policy> [max_moves]\n", argv[0]);
        return 2;
    }
    std::string pos_id = argv[1];
    std::string agent_policy = argv[2];
    std::string opp_policy = argv[3];
    int max_moves = (argc >= 5) ? std::atoi(argv[4]) : 80;

    boardSize = 15;
    debugEnable = false;
    piskvorkMessageEnable = false;

    const PositionSpec* spec = nullptr;
    for (const auto& p : get_positions()) {
        if (pos_id == p.id) {
            spec = &p;
            break;
        }
    }
    if (!spec) {
        std::fprintf(stderr, "Unknown pos_id: %s\n", pos_id.c_str());
        return 2;
    }

    Color** board = alloc_board(boardSize);
    for (const auto& st : spec->stones) {
        board[st.r][st.c] = st.color;
    }

    std::vector<int> actions;
    std::vector<int> move_players;
    std::vector<int> move_scores;
    std::vector<int> move_nodes;
    long long total_nodes_agent = 0;
    long long total_nodes_opp = 0;

    Color turn = BLACK; // agent always plays BLACK
    Color winner = 0;
    int moves_played = 0;

    while (moves_played < max_moves) {
        int score = 0;
        int nodes = 0;
        point mv = choose_move(turn == BLACK ? agent_policy : opp_policy, turn, board, score, nodes);
        if (mv.x < 0 || mv.y < 0) break;

        board[mv.x][mv.y] = turn;
        actions.push_back(mv.x * boardSize + mv.y);
        move_players.push_back(turn);
        move_scores.push_back(score);
        move_nodes.push_back(nodes);
        if (turn == BLACK) total_nodes_agent += nodes;
        else total_nodes_opp += nodes;
        moves_played++;

        winner = win(board);
        if (winner != 0) break;

        turn = getOtherColor(turn);
    }

    int final_score = 0;
    std::string outcome = "draw";
    bool solved = false;
    if (winner == BLACK) {
        final_score = 1;
        outcome = "agent_win";
        solved = true;
    } else if (winner == WHITE) {
        final_score = -1;
        outcome = "opponent_win";
        solved = false;
    }

    std::string final_board = board_to_string(board);

    std::cout << "{";
    std::cout << "\"pos_id\":\"" << spec->id << "\",";
    std::cout << "\"pos_desc\":\"" << spec->description << "\",";
    std::cout << "\"board_size\":" << boardSize << ",";
    std::cout << "\"agent_policy\":\"" << agent_policy << "\",";
    std::cout << "\"opp_policy\":\"" << opp_policy << "\",";
    std::cout << "\"winner\":" << winner << ",";
    std::cout << "\"outcome\":\"" << outcome << "\",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"final_score\":" << final_score << ",";
    std::cout << "\"frames_or_moves\":" << moves_played << ",";
    std::cout << "\"total_nodes_agent\":" << total_nodes_agent << ",";
    std::cout << "\"total_nodes_opp\":" << total_nodes_opp << ",";
    std::cout << "\"final_board\":\"" << final_board << "\",";

    auto print_vec = [](const char* key, const std::vector<int>& v, bool comma) {
        std::cout << "\"" << key << "\":[";
        for (size_t i = 0; i < v.size(); ++i) {
            if (i) std::cout << ",";
            std::cout << v[i];
        }
        std::cout << "]" << (comma ? "," : "");
    };
    print_vec("actions", actions, true);
    print_vec("move_players", move_players, true);
    print_vec("move_scores", move_scores, true);
    print_vec("move_nodes", move_nodes, false);
    std::cout << "}\n";

    free_board(board, boardSize);
    return 0;
}
