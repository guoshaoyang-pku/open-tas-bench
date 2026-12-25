// Deterministic C++17 Hive TAS Driver wrapping unmodified jonthysell/MzingaCpp
// License: MIT (matches upstream MzingaCpp)
#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <memory>
#include <random>
#include <sstream>
#include <string>
#include <vector>

#include "Board.h"
#include "Constants.h"
#include "Enums.h"
#include "Move.h"
#include "Position.h"

using namespace MzingaCpp;

namespace {

constexpr int kOffset = BoardSize / 2;
constexpr int kInf = 1000000;
constexpr int kWinScore = 100000;
constexpr int kNumPieces = static_cast<int>(PieceName::NumPieceNames);

struct EvalState {
    Position pos[kNumPieces];
    uint8_t height[BoardSize][BoardSize];
    int8_t topPiece[BoardSize][BoardSize];
    int8_t stackPieces[BoardSize][BoardSize][BoardStackSize];

    EvalState() {
        for (int i = 0; i < kNumPieces; ++i) pos[i] = NullPosition;
        for (int q = 0; q < BoardSize; ++q) {
            for (int r = 0; r < BoardSize; ++r) {
                height[q][r] = 0;
                topPiece[q][r] = -1;
                for (int s = 0; s < BoardStackSize; ++s) {
                    stackPieces[q][r][s] = -1;
                }
            }
        }
    }

    static bool inBounds(const Position &p) {
        int q = p.Q + kOffset;
        int r = p.R + kOffset;
        return q >= 0 && q < BoardSize && r >= 0 && r < BoardSize &&
               p.Stack >= 0 && p.Stack < BoardStackSize;
    }

    void removePiece(int pn, const Position &p) {
        if (!inBounds(p)) return;
        int q = p.Q + kOffset;
        int r = p.R + kOffset;
        stackPieces[q][r][p.Stack] = -1;
        uint8_t h = height[q][r];
        while (h > 0 && stackPieces[q][r][h - 1] == -1) --h;
        height[q][r] = h;
        topPiece[q][r] = (h > 0) ? stackPieces[q][r][h - 1] : -1;
        pos[pn] = NullPosition;
    }

    void placePiece(int pn, const Position &p) {
        if (!inBounds(p)) return;
        int q = p.Q + kOffset;
        int r = p.R + kOffset;
        stackPieces[q][r][p.Stack] = static_cast<int8_t>(pn);
        if (p.Stack + 1 > height[q][r]) {
            height[q][r] = static_cast<uint8_t>(p.Stack + 1);
        }
        topPiece[q][r] = static_cast<int8_t>(pn);
        pos[pn] = p;
    }

    void apply(const Move &m) {
        if (m == PassMove) return;
        int pn = static_cast<int>(m.PieceName);
        if (m.Source.Stack >= 0) removePiece(pn, m.Source);
        if (m.Destination.Stack >= 0) placePiece(pn, m.Destination);
    }

    void undo(const Move &m) {
        if (m == PassMove) return;
        int pn = static_cast<int>(m.PieceName);
        if (m.Destination.Stack >= 0) removePiece(pn, m.Destination);
        if (m.Source.Stack >= 0) placePiece(pn, m.Source);
    }

    int countQueenNeighbors(PieceName queen) const {
        Position qp = pos[static_cast<int>(queen)];
        if (qp.Stack < 0) return 0;
        int q = qp.Q + kOffset;
        int r = qp.R + kOffset;
        int cnt = 0;
        for (int d = 0; d < 6; ++d) {
            int nq = q + NeighborDeltas[d][0];
            int nr = r + NeighborDeltas[d][1];
            if (nq >= 0 && nq < BoardSize && nr >= 0 && nr < BoardSize) {
                if (height[nq][nr] > 0) ++cnt;
            }
        }
        return cnt;
    }

    bool queenCoveredByEnemy(PieceName queen, Color enemyColor) const {
        Position qp = pos[static_cast<int>(queen)];
        if (qp.Stack < 0) return false;
        int q = qp.Q + kOffset;
        int r = qp.R + kOffset;
        int top = topPiece[q][r];
        if (top < 0 || top == static_cast<int>(queen)) return false;
        return GetColor(static_cast<PieceName>(top)) == enemyColor;
    }

    int countEnemyAdjacentToQueen(PieceName queen, Color enemyColor) const {
        Position qp = pos[static_cast<int>(queen)];
        if (qp.Stack < 0) return 0;
        int q = qp.Q + kOffset;
        int r = qp.R + kOffset;
        int cnt = 0;
        for (int d = 0; d < 6; ++d) {
            int nq = q + NeighborDeltas[d][0];
            int nr = r + NeighborDeltas[d][1];
            if (nq >= 0 && nq < BoardSize && nr >= 0 && nr < BoardSize) {
                int top = topPiece[nq][nr];
                if (top >= 0 && GetColor(static_cast<PieceName>(top)) == enemyColor) ++cnt;
            }
        }
        return cnt;
    }

    int pieceValue(BugType bt) const {
        switch (bt) {
            case BugType::SoldierAnt: return 18;
            case BugType::Beetle: return 14;
            case BugType::Ladybug: return 14;
            case BugType::Mosquito: return 13;
            case BugType::Pillbug: return 13;
            case BugType::Grasshopper: return 11;
            case BugType::Spider: return 9;
            case BugType::QueenBee: return 5;
            default: return 0;
        }
    }

    // Score from White's perspective
    int evaluate(BoardState bs, int turn, int plyFromRoot) const {
        if (bs == BoardState::WhiteWins) return kWinScore - plyFromRoot;
        if (bs == BoardState::BlackWins) return -kWinScore + plyFromRoot;
        if (bs == BoardState::Draw) return 0;

        static const int kSurroundCurve[7] = {0, 35, 95, 195, 360, 680, 1200};
        int wqN = countQueenNeighbors(PieceName::wQ);
        int bqN = countQueenNeighbors(PieceName::bQ);
        int score = kSurroundCurve[bqN] - kSurroundCurve[wqN];

        // Enemy pieces directly on top of a Queen lock it down and aid surrounding
        if (queenCoveredByEnemy(PieceName::bQ, Color::White)) score += 140;
        if (queenCoveredByEnemy(PieceName::wQ, Color::Black)) score -= 140;

        // Slight bonus for attacking enemy Queen with our own mobile pieces
        score += 18 * countEnemyAdjacentToQueen(PieceName::bQ, Color::White);
        score -= 18 * countEnemyAdjacentToQueen(PieceName::wQ, Color::Black);

        // Material in play + tempo
        for (int i = 0; i < kNumPieces; ++i) {
            if (pos[i].Stack >= 0) {
                int val = pieceValue(GetBugType(static_cast<PieceName>(i)));
                if (GetColor(static_cast<PieceName>(i)) == Color::White) score += val;
                else score -= val;
            }
        }

        // Encourage placing Queen by turn 3 if not yet placed
        if (turn >= 4) {
            if (pos[static_cast<int>(PieceName::wQ)].Stack >= 0) score += 25;
            if (pos[static_cast<int>(PieceName::bQ)].Stack >= 0) score -= 25;
        }

        // Keep own queen mobile (penalty if buried under friendly beetle unless winning)
        return score;
    }
};

struct MoveKey {
    Move move;
    int orderHint;
};

bool compareMoveDet(const Move &a, const Move &b) {
    if (a.PieceName != b.PieceName) return static_cast<int>(a.PieceName) < static_cast<int>(b.PieceName);
    if (a.Source.Q != b.Source.Q) return a.Source.Q < b.Source.Q;
    if (a.Source.R != b.Source.R) return a.Source.R < b.Source.R;
    if (a.Source.Stack != b.Source.Stack) return a.Source.Stack < b.Source.Stack;
    if (a.Destination.Q != b.Destination.Q) return a.Destination.Q < b.Destination.Q;
    if (a.Destination.R != b.Destination.R) return a.Destination.R < b.Destination.R;
    return a.Destination.Stack < b.Destination.Stack;
}

int hexDist(const Position &a, const Position &b) {
    int dq = a.Q - b.Q;
    int dr = a.R - b.R;
    return (std::abs(dq) + std::abs(dq + dr) + std::abs(dr)) / 2;
}

std::vector<Move> getOrderedMoves(Board &board, const EvalState &es, Color stm) {
    auto valid = board.GetValidMoves();
    std::vector<MoveKey> items;
    items.reserve(valid->size());

    PieceName enemyQ = (stm == Color::White) ? PieceName::bQ : PieceName::wQ;
    Position eqp = es.pos[static_cast<int>(enemyQ)];
    bool eqPlaced = eqp.Stack >= 0;

    for (const auto &m : *valid) {
        int hint = 0;
        if (m != PassMove) {
            if (eqPlaced) {
                int dDest = hexDist(m.Destination, eqp);
                if (dDest == 0) hint += 500; // Climb onto enemy Queen!
                else if (dDest == 1) hint += 220; // Surround enemy Queen!
                else hint += std::max(0, 30 - dDest * 4);
            }
            BugType bt = GetBugType(m.PieceName);
            if (m.Source.Stack >= 0) hint += 15; // Moving piece
            if (bt == BugType::SoldierAnt) hint += 14;
            else if (bt == BugType::Beetle) hint += 12;
            else if (bt == BugType::Ladybug) hint += 11;
            else if (bt == BugType::Mosquito) hint += 10;
            else if (bt == BugType::Grasshopper) hint += 9;
            else if (bt == BugType::Pillbug) hint += 8;
        }
        items.push_back({m, hint});
    }

    std::sort(items.begin(), items.end(), [](const MoveKey &a, const MoveKey &b) {
        if (a.orderHint != b.orderHint) return a.orderHint > b.orderHint;
        return compareMoveDet(a.move, b.move);
    });

    std::vector<Move> out;
    out.reserve(items.size());
    for (const auto &it : items) out.push_back(it.move);
    return out;
}

struct SearchStats {
    uint64_t nodes = 0;
    uint64_t nodeLimit = 0;
    bool aborted = false;
};

int negamax(Board &board, EvalState &es, int depth, int alpha, int beta,
            int plyFromRoot, int colorSign, SearchStats &stats) {
    ++stats.nodes;
    if (stats.nodeLimit > 0 && stats.nodes >= stats.nodeLimit) {
        stats.aborted = true;
        return colorSign * es.evaluate(board.GetBoardState(), board.GetCurrentTurn(), plyFromRoot);
    }

    BoardState bs = board.GetBoardState();
    if (GameIsOver(bs) || depth <= 0) {
        return colorSign * es.evaluate(bs, board.GetCurrentTurn(), plyFromRoot);
    }

    Color stm = (colorSign == 1) ? Color::White : Color::Black;
    auto moves = getOrderedMoves(board, es, stm);
    if (moves.empty()) {
        return colorSign * es.evaluate(bs, board.GetCurrentTurn(), plyFromRoot);
    }

    int best = -kInf;
    for (const auto &m : moves) {
        std::string ms;
        if (!board.TryPlayMove(m, ms)) continue;
        es.apply(m);
        int val = -negamax(board, es, depth - 1, -beta, -alpha, plyFromRoot + 1, -colorSign, stats);
        es.undo(m);
        board.TryUndoLastMove();

        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (alpha >= beta) break;
        if (stats.aborted) break;
    }
    return best;
}

struct AgentSpec {
    std::string name;
    int maxDepth = 1;
    uint64_t nodeLimit = 0;
    bool isRandom = false;
};

AgentSpec parseAgent(const std::string &s, uint64_t defaultNodeLimit) {
    AgentSpec spec;
    spec.name = s;
    if (s == "random_d0" || s == "random") {
        spec.isRandom = true;
        spec.maxDepth = 0;
    } else if (s == "greedy_d1" || s == "d1") {
        spec.maxDepth = 1;
        spec.nodeLimit = 0;
    } else if (s == "ab_d2" || s == "d2") {
        spec.maxDepth = 2;
        spec.nodeLimit = defaultNodeLimit;
    } else if (s == "ab_d3" || s == "d3") {
        spec.maxDepth = 3;
        spec.nodeLimit = defaultNodeLimit;
    } else if (s == "ab_d4" || s == "d4") {
        spec.maxDepth = 4;
        spec.nodeLimit = defaultNodeLimit;
    } else {
        std::cerr << "Unknown agent: " << s << "\n";
        std::exit(2);
    }
    return spec;
}

struct MoveChoice {
    Move move;
    int score = 0;
    int completedDepth = 0;
    uint64_t nodes = 0;
};

MoveChoice chooseMove(Board &board, EvalState &es, const AgentSpec &agent,
                      Color stm, std::mt19937 &rng) {
    auto moves = getOrderedMoves(board, es, stm);
    MoveChoice res;
    if (moves.empty()) {
        res.move = PassMove;
        return res;
    }
    if (moves.size() == 1) {
        res.move = moves[0];
        res.completedDepth = 0;
        res.nodes = 1;
        return res;
    }
    if (agent.isRandom) {
        std::uniform_int_distribution<size_t> dist(0, moves.size() - 1);
        res.move = moves[dist(rng)];
        res.completedDepth = 0;
        res.nodes = 1;
        return res;
    }

    int colorSign = (stm == Color::White) ? 1 : -1;
    uint64_t totalNodes = 0;
    Move bestMove = moves[0];
    int bestScore = -kInf;
    int completed = 0;

    // Iterative deepening up to agent.maxDepth with deterministic node budget
    for (int d = 1; d <= agent.maxDepth; ++d) {
        SearchStats stats;
        stats.nodeLimit = (d == 1) ? 0 : agent.nodeLimit; // Always finish depth 1 completely

        Move iterBest = moves[0];
        int iterScore = -kInf;
        int alpha = -kInf;
        int beta = kInf;

        for (const auto &m : moves) {
            std::string ms;
            if (!board.TryPlayMove(m, ms)) continue;
            es.apply(m);
            int val = -negamax(board, es, d - 1, -beta, -alpha, 1, -colorSign, stats);
            es.undo(m);
            board.TryUndoLastMove();

            if (!stats.aborted && val > iterScore) {
                iterScore = val;
                iterBest = m;
            }
            if (!stats.aborted && val > alpha) {
                alpha = val;
            }
            if (stats.aborted) break;
        }

        totalNodes += stats.nodes;
        if (!stats.aborted) {
            bestMove = iterBest;
            bestScore = iterScore;
            completed = d;
            // Re-order root best move to front for next iteration
            auto it = std::find(moves.begin(), moves.end(), bestMove);
            if (it != moves.end() && it != moves.begin()) {
                std::rotate(moves.begin(), it, it + 1);
            }
            if (bestScore >= kWinScore - 50) break; // Forced win found
        } else {
            break;
        }
    }

    res.move = bestMove;
    res.score = bestScore;
    res.completedDepth = completed;
    res.nodes = totalNodes;
    return res;
}

std::string jsonEscape(const std::string &s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (char c : s) {
        if (c == '"') out += "\\\"";
        else if (c == '\\') out += "\\\\";
        else if (c == '\n') out += "\\n";
        else if (c == '\r') out += "\\r";
        else if (c == '\t') out += "\\t";
        else out += c;
    }
    return out;
}

std::vector<std::string> splitMoves(const std::string &s) {
    std::vector<std::string> out;
    if (s.empty()) return out;
    std::stringstream ss(s);
    std::string tok;
    while (std::getline(ss, tok, ';')) {
        if (!tok.empty()) out.push_back(tok);
    }
    return out;
}

} // namespace

int main(int argc, char **argv) {
    std::string gameTypeStr = "Base";
    std::string openingStr;
    std::string whiteAgentStr = "greedy_d1";
    std::string blackAgentStr = "greedy_d1";
    int maxPlies = 80;
    uint64_t nodeLimit = 6000;
    uint32_t seed = 42;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        auto nextArg = [&](const char *flag) -> std::string {
            if (i + 1 >= argc) {
                std::cerr << "Missing value for " << flag << "\n";
                std::exit(2);
            }
            return argv[++i];
        };
        if (arg == "--game-type") gameTypeStr = nextArg("--game-type");
        else if (arg == "--opening") openingStr = nextArg("--opening");
        else if (arg == "--white-agent") whiteAgentStr = nextArg("--white-agent");
        else if (arg == "--black-agent") blackAgentStr = nextArg("--black-agent");
        else if (arg == "--max-plies") maxPlies = std::stoi(nextArg("--max-plies"));
        else if (arg == "--node-limit") nodeLimit = std::stoull(nextArg("--node-limit"));
        else if (arg == "--seed") seed = static_cast<uint32_t>(std::stoul(nextArg("--seed")));
        else {
            std::cerr << "Unknown flag: " << arg << "\n";
            return 2;
        }
    }

    GameType gt = GetGameTypeValue(gameTypeStr.c_str());
    if (gt == GameType::INVALID) {
        std::cerr << "Invalid game type: " << gameTypeStr << "\n";
        return 2;
    }

    Board board(gt);
    EvalState es;
    std::vector<std::string> openingMoves = splitMoves(openingStr);
    std::vector<std::string> playedMoves;

    for (const auto &om : openingMoves) {
        Move m;
        std::string norm;
        if (!board.TryParseMove(om, m, norm)) {
            std::cerr << "Failed to parse opening move: " << om << "\n";
            return 3;
        }
        if (!board.TryPlayMove(m, norm)) {
            std::cerr << "Invalid opening move: " << om << " (norm: " << norm << ")\n";
            return 3;
        }
        es.apply(m);
        playedMoves.push_back(norm);
    }

    AgentSpec whiteAgent = parseAgent(whiteAgentStr, nodeLimit);
    AgentSpec blackAgent = parseAgent(blackAgentStr, nodeLimit);
    std::mt19937 rng(seed);

    uint64_t whiteNodes = 0, blackNodes = 0;
    int whiteMaxDepthDone = 0, blackMaxDepthDone = 0;
    int whiteMinDepthDone = 99, blackMinDepthDone = 99;
    int pliesSearched = 0;

    while (GameInProgress(board.GetBoardState()) && pliesSearched < maxPlies) {
        bool isWhite = (board.GetCurrentTurn() % 2 == 0);
        Color stm = isWhite ? Color::White : Color::Black;
        const AgentSpec &agent = isWhite ? whiteAgent : blackAgent;

        MoveChoice mc = chooseMove(board, es, agent, stm, rng);
        std::string ms;
        board.TryGetMoveString(mc.move, ms);
        if (!board.TryPlayMove(mc.move, ms)) {
            std::cerr << "Engine selected illegal move: " << ms << "\n";
            return 4;
        }
        es.apply(mc.move);
        playedMoves.push_back(ms);

        if (isWhite) {
            whiteNodes += mc.nodes;
            whiteMaxDepthDone = std::max(whiteMaxDepthDone, mc.completedDepth);
            whiteMinDepthDone = std::min(whiteMinDepthDone, mc.completedDepth);
        } else {
            blackNodes += mc.nodes;
            blackMaxDepthDone = std::max(blackMaxDepthDone, mc.completedDepth);
            blackMinDepthDone = std::min(blackMinDepthDone, mc.completedDepth);
        }
        ++pliesSearched;
    }

    if (whiteMinDepthDone == 99) whiteMinDepthDone = 0;
    if (blackMinDepthDone == 99) blackMinDepthDone = 0;

    BoardState bs = board.GetBoardState();
    std::string outcome;
    int whiteScore = 0;
    bool solved = false;
    std::string winner = "none";
    if (bs == BoardState::WhiteWins) {
        outcome = "white_win";
        whiteScore = 1;
        solved = true;
        winner = "white";
    } else if (bs == BoardState::BlackWins) {
        outcome = "black_win";
        whiteScore = -1;
        solved = false;
        winner = "black";
    } else if (bs == BoardState::Draw) {
        outcome = "draw";
        whiteScore = 0;
        solved = false;
        winner = "draw";
    } else {
        outcome = "max_plies_draw";
        whiteScore = 0;
        solved = false;
        winner = "none";
    }

    int wqSurr = es.countQueenNeighbors(PieceName::wQ);
    int bqSurr = es.countQueenNeighbors(PieceName::bQ);
    std::string finalGameString = board.GetGameString();

    std::cout << "{";
    std::cout << "\"game_type\":\"" << jsonEscape(GetEnumString(gt)) << "\",";
    std::cout << "\"opening_plies\":" << openingMoves.size() << ",";
    std::cout << "\"plies_searched\":" << pliesSearched << ",";
    std::cout << "\"total_plies\":" << playedMoves.size() << ",";
    std::cout << "\"board_state\":\"" << jsonEscape(GetEnumString(bs)) << "\",";
    std::cout << "\"outcome\":\"" << outcome << "\",";
    std::cout << "\"winner\":\"" << winner << "\",";
    std::cout << "\"white_outcome_score\":" << whiteScore << ",";
    std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
    std::cout << "\"white_agent\":\"" << jsonEscape(whiteAgentStr) << "\",";
    std::cout << "\"black_agent\":\"" << jsonEscape(blackAgentStr) << "\",";
    std::cout << "\"node_limit\":" << nodeLimit << ",";
    std::cout << "\"seed\":" << seed << ",";
    std::cout << "\"white_nodes\":" << whiteNodes << ",";
    std::cout << "\"black_nodes\":" << blackNodes << ",";
    std::cout << "\"white_min_depth\":" << whiteMinDepthDone << ",";
    std::cout << "\"white_max_depth\":" << whiteMaxDepthDone << ",";
    std::cout << "\"black_min_depth\":" << blackMinDepthDone << ",";
    std::cout << "\"black_max_depth\":" << blackMaxDepthDone << ",";
    std::cout << "\"white_queen_surrounded\":" << wqSurr << ",";
    std::cout << "\"black_queen_surrounded\":" << bqSurr << ",";
    std::cout << "\"final_game_string\":\"" << jsonEscape(finalGameString) << "\",";
    std::cout << "\"actions\":[";
    for (size_t i = 0; i < playedMoves.size(); ++i) {
        if (i > 0) std::cout << ",";
        std::cout << "\"" << jsonEscape(playedMoves[i]) << "\"";
    }
    std::cout << "]}\n";
    return 0;
}
