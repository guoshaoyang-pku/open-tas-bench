#include "ai.h"
#include "board.h"
#include "wincheck.h"

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <iostream>
#include <random>
#include <regex>
#include <sstream>
#include <string>
#include <vector>

using namespace std;

struct MoveStats {
    int col = -1;
    int score = 0;
    int tt_lookups = 0;
    int tt_hits = 0;
    int tt_hit_rate_pct = 0;
    double elapsed_ms = 0.0;
};

static MoveStats callAIGetBestMove(const Board& board, int player, int depth) {
    MoveStats st;
    streambuf* oldBuf = cout.rdbuf();
    ostringstream capture;
    cout.rdbuf(capture.rdbuf());

    auto t0 = chrono::steady_clock::now();
    st.col = getBestMove(board, player, depth);
    auto t1 = chrono::steady_clock::now();

    cout.rdbuf(oldBuf);
    st.elapsed_ms = chrono::duration<double, milli>(t1 - t0).count();

    string out = capture.str();
    smatch m;
    regex ttRe(R"(\[TT\]\s+Lookups:\s*(\d+)\s*\|\s*Hits:\s*(\d+)\s*\|\s*Hit rate:\s*(\d+)%)");
    if (regex_search(out, m, ttRe)) {
        st.tt_lookups = stoi(m[1].str());
        st.tt_hits = stoi(m[2].str());
        st.tt_hit_rate_pct = stoi(m[3].str());
    }
    regex idRe(R"(score\s+(-?\d+))");
    auto begin = sregex_iterator(out.begin(), out.end(), idRe);
    auto end = sregex_iterator();
    for (auto it = begin; it != end; ++it) {
        st.score = stoi((*it)[1].str());
    }
    return st;
}

static int scoreWindowGreedy(const vector<int>& w, int player) {
    int opp = (player == PLAYER1) ? PLAYER2 : PLAYER1;
    int p = 0, o = 0, e = 0;
    for (int c : w) {
        if (c == player) p++;
        else if (c == opp) o++;
        else e++;
    }
    if (p > 0 && o > 0) return 0;
    if (p == 4) return 1000;
    if (p == 3 && e == 1) return 50;
    if (p == 2 && e == 2) return 10;
    if (o == 3 && e == 1) return -80;
    if (o == 2 && e == 2) return -10;
    return 0;
}

static int evalGreedy(const Board& board, int player) {
    int score = 0;
    for (int r = 0; r < ROWS; r++)
        if (board[r][COLS / 2] == player) score += 6;
    for (int r = 0; r < ROWS; r++)
        for (int c = 0; c <= COLS - 4; c++)
            score += scoreWindowGreedy({board[r][c], board[r][c+1], board[r][c+2], board[r][c+3]}, player);
    for (int c = 0; c < COLS; c++)
        for (int r = 0; r <= ROWS - 4; r++)
            score += scoreWindowGreedy({board[r][c], board[r+1][c], board[r+2][c], board[r+3][c]}, player);
    for (int r = 0; r <= ROWS - 4; r++)
        for (int c = 0; c <= COLS - 4; c++)
            score += scoreWindowGreedy({board[r][c], board[r+1][c+1], board[r+2][c+2], board[r+3][c+3]}, player);
    for (int r = 3; r < ROWS; r++)
        for (int c = 0; c <= COLS - 4; c++)
            score += scoreWindowGreedy({board[r][c], board[r-1][c+1], board[r-2][c+2], board[r-3][c+3]}, player);
    return score;
}

static int getGreedyMove(const Board& board, int player) {
    int opp = (player == PLAYER1) ? PLAYER2 : PLAYER1;
    vector<int> moves = getValidMoves(board);
    sort(moves.begin(), moves.end(), [](int a, int b) {
        return abs(a - 3) < abs(b - 3);
    });
    // Immediate win
    for (int col : moves) {
        Board tmp = copyBoard(board);
        dropDisc(tmp, col, player);
        if (checkWin(tmp, player)) return col;
    }
    // Immediate block
    for (int col : moves) {
        Board tmp = copyBoard(board);
        dropDisc(tmp, col, opp);
        if (checkWin(tmp, opp)) return col;
    }
    // Best 1-ply heuristic
    int bestCol = moves[0];
    int bestScore = -1000000000;
    for (int col : moves) {
        Board tmp = copyBoard(board);
        dropDisc(tmp, col, player);
        int sc = evalGreedy(tmp, player);
        if (sc > bestScore) {
            bestScore = sc;
            bestCol = col;
        }
    }
    return bestCol;
}

static string boardToString(const Board& b) {
    string s;
    s.reserve(ROWS * COLS);
    for (int r = 0; r < ROWS; r++)
        for (int c = 0; c < COLS; c++)
            s.push_back((char)('0' + b[r][c]));
    return s;
}

static int runGame(const string& p1Type, int p1Depth, const string& p2Type, int p2Depth, uint32_t rngSeed) {
    initZobrist();
    mt19937 rng(rngSeed);
    Board board = createBoard();

    vector<int> moves;
    vector<int> movePlayers;
    vector<int> moveLookups;
    vector<int> moveHits;
    vector<int> moveScores;
    vector<double> moveMs;
    long long totalLookups = 0;
    long long totalHits = 0;
    double totalAiMs = 0.0;

    int player = PLAYER1;
    int winner = 0;
    while (!isBoardFull(board)) {
        string pType = (player == PLAYER1) ? p1Type : p2Type;
        int pDepth = (player == PLAYER1) ? p1Depth : p2Depth;
        int col = -1;
        if (pType == "ai") {
            MoveStats st = callAIGetBestMove(board, player, pDepth);
            col = st.col;
            moveLookups.push_back(st.tt_lookups);
            moveHits.push_back(st.tt_hits);
            moveScores.push_back(st.score);
            moveMs.push_back(st.elapsed_ms);
            totalLookups += st.tt_lookups;
            totalHits += st.tt_hits;
            totalAiMs += st.elapsed_ms;
        } else if (pType == "greedy") {
            col = getGreedyMove(board, player);
            moveLookups.push_back(0);
            moveHits.push_back(0);
            moveScores.push_back(0);
            moveMs.push_back(0.0);
        } else if (pType == "random") {
            vector<int> valid = getValidMoves(board);
            uniform_int_distribution<size_t> dist(0, valid.size() - 1);
            col = valid[dist(rng)];
            moveLookups.push_back(0);
            moveHits.push_back(0);
            moveScores.push_back(0);
            moveMs.push_back(0.0);
        } else {
            cerr << "Unknown player type: " << pType << "\n";
            return 2;
        }

        if (!isValidMove(board, col)) {
            cerr << "Invalid move: " << col << "\n";
            return 3;
        }
        dropDisc(board, col, player);
        moves.push_back(col);
        movePlayers.push_back(player);

        if (checkWin(board, player)) {
            winner = player;
            break;
        }
        player = (player == PLAYER1) ? PLAYER2 : PLAYER1;
    }

    cout << "{\n";
    cout << "  \"p1\": \"" << p1Type << "\",\n";
    cout << "  \"p1_depth\": " << p1Depth << ",\n";
    cout << "  \"p2\": \"" << p2Type << "\",\n";
    cout << "  \"p2_depth\": " << p2Depth << ",\n";
    cout << "  \"rng_seed\": " << rngSeed << ",\n";
    cout << "  \"winner\": " << winner << ",\n";
    cout << "  \"plies\": " << moves.size() << ",\n";
    cout << "  \"total_tt_lookups\": " << totalLookups << ",\n";
    cout << "  \"total_tt_hits\": " << totalHits << ",\n";
    cout << "  \"tt_hit_rate_pct\": " << (totalLookups > 0 ? (100.0 * totalHits / totalLookups) : 0.0) << ",\n";
    cout << "  \"ai_elapsed_ms\": " << totalAiMs << ",\n";
    cout << "  \"final_board\": \"" << boardToString(board) << "\",\n";
    cout << "  \"moves\": [";
    for (size_t i = 0; i < moves.size(); i++) {
        if (i) cout << ", ";
        cout << moves[i];
    }
    cout << "],\n";
    cout << "  \"move_players\": [";
    for (size_t i = 0; i < movePlayers.size(); i++) {
        if (i) cout << ", ";
        cout << movePlayers[i];
    }
    cout << "],\n";
    cout << "  \"move_scores\": [";
    for (size_t i = 0; i < moveScores.size(); i++) {
        if (i) cout << ", ";
        cout << moveScores[i];
    }
    cout << "],\n";
    cout << "  \"move_tt_lookups\": [";
    for (size_t i = 0; i < moveLookups.size(); i++) {
        if (i) cout << ", ";
        cout << moveLookups[i];
    }
    cout << "],\n";
    cout << "  \"move_tt_hits\": [";
    for (size_t i = 0; i < moveHits.size(); i++) {
        if (i) cout << ", ";
        cout << moveHits[i];
    }
    cout << "]\n";
    cout << "}\n";
    return 0;
}

struct Puzzle {
    string id;
    string name;
    int player;
    int expected_col;
    string source;
    vector<tuple<int, int, int>> discs; // (row, col, player)
};

static vector<Puzzle> getPuzzles() {
    vector<Puzzle> p;
    // 1-6: exact upstream src/test.cpp cases
    p.push_back({"p01_upstream_near_win", "Near Win (Horizontal)", PLAYER1, 3, "upstream:src/test.cpp:testCase1",
        {{5,0,1},{5,1,1},{5,2,1},{5,4,2},{4,4,2}}});
    p.push_back({"p02_upstream_defensive_block", "Defensive Block (Vertical)", PLAYER2, 3, "upstream:src/test.cpp:testCase2",
        {{5,3,1},{4,3,1},{3,3,1},{5,2,2},{5,4,2}}});
    p.push_back({"p03_upstream_center_pref", "Center Preference (Empty)", PLAYER1, 3, "upstream:src/test.cpp:testCase3",
        {}});
    p.push_back({"p04_upstream_block_diag", "Block Diagonal (Ascending)", PLAYER2, 5, "upstream:src/test.cpp:testCase4",
        {{5,2,1},{5,3,2},{4,3,1},{5,4,2},{4,4,2},{3,4,1},{5,5,2},{4,5,2},{3,5,2}}});
    p.push_back({"p05_upstream_win_over_block", "Win Over Block", PLAYER1, 4, "upstream:src/test.cpp:testCase5",
        {{5,1,1},{5,2,1},{5,3,1},{5,0,2},{4,0,2},{3,0,2}}});
    p.push_back({"p06_upstream_lookahead_block", "Lookahead Block (Diagonal)", PLAYER1, 4, "upstream:src/test.cpp:testCase6",
        {{5,1,2},{5,2,1},{4,2,2},{5,3,1},{4,3,1},{3,3,2},{5,4,1},{4,4,1},{3,4,1}}});
    // 7-10: additional tactical Connect Four puzzles
    p.push_back({"p07_vertical_win_in_1", "Vertical Win in 1", PLAYER1, 2, "custom:tactical",
        {{5,2,1},{4,2,1},{3,2,1},{5,3,2},{4,3,2},{5,4,2}}});
    p.push_back({"p08_descending_diag_win", "Descending Diagonal Win in 1", PLAYER1, 4, "custom:tactical",
        {{5,1,2},{4,1,2},{3,1,2},{2,1,1},{5,2,2},{4,2,2},{3,2,1},{5,3,2},{4,3,1}}});
    p.push_back({"p09_block_horiz_threat", "Block Horizontal 3-in-a-Row", PLAYER2, 5, "custom:tactical",
        {{5,2,1},{5,3,1},{5,4,1},{5,1,2},{4,1,2}}});
    p.push_back({"p10_double_win_fork_avoid", "Prevent Opponent Open-3 Fork", PLAYER2, 3, "custom:tactical",
        {{5,2,1},{5,4,1},{4,2,2},{4,4,2}}});
    return p;
}

static int runPuzzles(int depth) {
    auto puzzles = getPuzzles();
    cout << "{\n  \"depth\": " << depth << ",\n  \"puzzles\": [\n";
    int passed = 0;
    for (size_t i = 0; i < puzzles.size(); i++) {
        initZobrist();
        const auto& pz = puzzles[i];
        Board board = createBoard();
        for (const auto& [r, c, pl] : pz.discs) {
            board[r][c] = pl;
        }
        MoveStats st = callAIGetBestMove(board, pz.player, depth);
        bool ok = (st.col == pz.expected_col);
        if (ok) passed++;
        cout << "    {\n";
        cout << "      \"id\": \"" << pz.id << "\",\n";
        cout << "      \"name\": \"" << pz.name << "\",\n";
        cout << "      \"source\": \"" << pz.source << "\",\n";
        cout << "      \"player\": " << pz.player << ",\n";
        cout << "      \"board\": \"" << boardToString(board) << "\",\n";
        cout << "      \"expected_col\": " << pz.expected_col << ",\n";
        cout << "      \"chosen_col\": " << st.col << ",\n";
        cout << "      \"passed\": " << (ok ? "true" : "false") << ",\n";
        cout << "      \"score\": " << st.score << ",\n";
        cout << "      \"tt_lookups\": " << st.tt_lookups << ",\n";
        cout << "      \"tt_hits\": " << st.tt_hits << ",\n";
        cout << "      \"tt_hit_rate_pct\": " << st.tt_hit_rate_pct << ",\n";
        cout << "      \"elapsed_ms\": " << st.elapsed_ms << "\n";
        cout << "    }" << (i + 1 < puzzles.size() ? "," : "") << "\n";
    }
    cout << "  ],\n";
    cout << "  \"passed\": " << passed << ",\n";
    cout << "  \"total\": " << puzzles.size() << "\n";
    cout << "}\n";
    return 0;
}

int main(int argc, char** argv) {
    if (argc < 2) {
        cerr << "Usage:\n"
             << "  " << argv[0] << " game <p1_type> <p1_depth> <p2_type> <p2_depth> <rng_seed>\n"
             << "  " << argv[0] << " puzzles <depth>\n";
        return 1;
    }
    string mode = argv[1];
    if (mode == "game" && argc >= 7) {
        return runGame(argv[2], stoi(argv[3]), argv[4], stoi(argv[5]), (uint32_t)stoul(argv[6]));
    } else if (mode == "puzzles" && argc >= 3) {
        return runPuzzles(stoi(argv[2]));
    }
    cerr << "Invalid arguments.\n";
    return 1;
}
