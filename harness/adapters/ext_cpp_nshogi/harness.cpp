//
// open-tas-bench adapter harness for nyashiki/nshogi (MIT, commit 8907f01f5c01)
// Deterministic C++20 Shogi benchmark driver:
//   - baseline_greedy_d1: depth-1 pure material greedy (deterministic SFEN tie-break)
//   - tas_id_alphabeta_tt_d4: iterative-deepening negamax alpha-beta + TT + killers +
//     mate1ply shortcut + quiescence search (100% deterministic node budget)
//   - Opponent: fixed deterministic depth-2 alpha-beta (opp_alphabeta_d2)
//

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include "core/initializer.h"
#include "core/movegenerator.h"
#include "core/position.h"
#include "core/state.h"
#include "core/types.h"
#include "io/sfen.h"
#include "solver/mate1ply.h"

namespace nc = nshogi::core;
namespace ns = nshogi::io::sfen;

static constexpr int INF_SCORE = 100000;
static constexpr int MATE_SCORE = 50000;
static constexpr int MAX_PLY = 64;

static int pieceValue(nc::PieceTypeKind pt, bool inHand) noexcept {
    int v = 0;
    switch (pt) {
        case nc::PTK_Pawn:      v = 100; break;
        case nc::PTK_Lance:     v = 350; break;
        case nc::PTK_Knight:    v = 400; break;
        case nc::PTK_Silver:    v = 550; break;
        case nc::PTK_Gold:      v = 600; break;
        case nc::PTK_Bishop:    v = 850; break;
        case nc::PTK_Rook:      v = 1000; break;
        case nc::PTK_ProPawn:   v = 600; break;
        case nc::PTK_ProLance:  v = 600; break;
        case nc::PTK_ProKnight: v = 600; break;
        case nc::PTK_ProSilver: v = 600; break;
        case nc::PTK_ProBishop: v = 1150; break;
        case nc::PTK_ProRook:   v = 1300; break;
        case nc::PTK_King:      v = 0; break;
        default:                v = 0; break;
    }
    return inHand ? (v + v / 10) : v;
}

static int pieceMaterialDiffBlack(const nc::Position& pos) noexcept {
    int score = 0;
    for (nc::Square sq : nc::Squares) {
        nc::PieceKind pk = pos.pieceOn(sq);
        if (pk == nc::PK_Empty) continue;
        nc::Color c = nc::getColor(pk);
        nc::PieceTypeKind pt = nc::getPieceType(pk);
        int val = pieceValue(pt, false);
        score += (c == nc::Black) ? val : -val;
    }
    static constexpr nc::PieceTypeKind handTypes[] = {
        nc::PTK_Pawn, nc::PTK_Lance, nc::PTK_Knight, nc::PTK_Silver,
        nc::PTK_Bishop, nc::PTK_Rook, nc::PTK_Gold
    };
    for (nc::PieceTypeKind pt : handTypes) {
        int val = pieceValue(pt, true);
        score += static_cast<int>(pos.getStandCount(nc::Black, pt)) * val;
        score -= static_cast<int>(pos.getStandCount(nc::White, pt)) * val;
    }
    return score;
}

static inline int sqRank(nc::Square sq) noexcept {
    return 8 - (static_cast<int>(sq) % 9);
}

static inline int sqFile(nc::Square sq) noexcept {
    return static_cast<int>(sq) / 9;
}

static int evalPosition(const nc::State& state, bool materialOnly) noexcept {
    const nc::Position& pos = state.getPosition();
    int score = 0;
    nc::Square bk = state.getKingSquare(nc::Black);
    nc::Square wk = state.getKingSquare(nc::White);

    for (nc::Square sq : nc::Squares) {
        nc::PieceKind pk = pos.pieceOn(sq);
        if (pk == nc::PK_Empty) continue;
        nc::Color c = nc::getColor(pk);
        nc::PieceTypeKind pt = nc::getPieceType(pk);
        int val = pieceValue(pt, false);

        if (!materialOnly && pt != nc::PTK_King) {
            int r = sqRank(sq);
            int advance = (c == nc::Black) ? (8 - r) : r;
            if (pt == nc::PTK_Pawn) {
                val += advance * 4;
            } else if (pt == nc::PTK_Silver || pt == nc::PTK_Gold ||
                       pt == nc::PTK_ProPawn || pt == nc::PTK_ProLance ||
                       pt == nc::PTK_ProKnight || pt == nc::PTK_ProSilver) {
                val += advance * 5;
            } else if (pt == nc::PTK_Rook || pt == nc::PTK_Bishop ||
                       pt == nc::PTK_ProRook || pt == nc::PTK_ProBishop) {
                val += advance * 6;
            }
            nc::Square oppK = (c == nc::Black) ? wk : bk;
            if (nc::checkRange(oppK)) {
                int dist = std::abs(sqFile(sq) - sqFile(oppK)) + std::abs(sqRank(sq) - sqRank(oppK));
                if (dist <= 3) {
                    val += (4 - dist) * 18;
                } else if (dist <= 5) {
                    val += (6 - dist) * 5;
                }
            }
        }
        score += (c == nc::Black) ? val : -val;
    }

    static constexpr nc::PieceTypeKind handTypes[] = {
        nc::PTK_Pawn, nc::PTK_Lance, nc::PTK_Knight, nc::PTK_Silver,
        nc::PTK_Bishop, nc::PTK_Rook, nc::PTK_Gold
    };
    for (nc::PieceTypeKind pt : handTypes) {
        int val = pieceValue(pt, true);
        score += static_cast<int>(pos.getStandCount(nc::Black, pt)) * val;
        score -= static_cast<int>(pos.getStandCount(nc::White, pt)) * val;
    }

    return (state.getSideToMove() == nc::Black) ? score : -score;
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

enum TTFlag : uint8_t { TT_NONE = 0, TT_EXACT = 1, TT_LOWER = 2, TT_UPPER = 3 };

struct TTEntry {
    uint64_t key = 0;
    int32_t score = 0;
    uint32_t bestMove = 0;
    int8_t depth = -1;
    uint8_t flag = TT_NONE;
};

static constexpr size_t TT_SIZE = 1u << 18;
static constexpr size_t TT_MASK = TT_SIZE - 1;

struct SearchStats {
    uint64_t nodes = 0;
    uint64_t ttHits = 0;
    uint64_t nodeBudget = 200000;
    bool aborted = false;
};

class SearchEngine {
 public:
    std::vector<TTEntry> tt;
    std::array<std::array<uint32_t, 2>, MAX_PLY + 4> killers{};
    SearchStats stats;

    SearchEngine() : tt(TT_SIZE) {}

    void resetTT() {
        std::fill(tt.begin(), tt.end(), TTEntry{});
        for (auto& k : killers) k = {0, 0};
    }

    int scoreMoveForOrder(const nc::Move32& m, uint32_t ttMove, int ply) const noexcept {
        if (m.value() == ttMove && ttMove != 0) return 1000000;
        int s = 0;
        nc::PieceTypeKind cap = m.capturePieceType();
        if (cap != nc::PTK_Empty) {
            s += 500000 + pieceValue(cap, false) * 16 - pieceValue(m.pieceType(), false);
        }
        if (m.promote()) {
            s += 300000;
        }
        if (ply >= 0 && ply < MAX_PLY) {
            if (m.value() == killers[ply][0]) s += 200000;
            else if (m.value() == killers[ply][1]) s += 190000;
        }
        if (m.drop()) {
            s += 5000 + pieceValue(m.pieceType(), false);
        }
        return s;
    }

    int qsearch(nc::State& state, int alpha, int beta, int qdepth, int ply) {
        stats.nodes++;
        if (stats.nodes >= stats.nodeBudget) {
            stats.aborted = true;
            return evalPosition(state, false);
        }

        int standPat = evalPosition(state, false);
        if (qdepth <= 0 || ply >= MAX_PLY) {
            return standPat;
        }
        if (standPat >= beta) return beta;
        if (standPat > alpha) alpha = standPat;

        nc::MoveList moves = nc::MoveGenerator::generateLegalCaptureMoves<true>(state);
        if (moves.size() == 0) return standPat;

        std::vector<nc::Move32> ordered;
        ordered.reserve(moves.size());
        for (const auto& m : moves) ordered.push_back(m);
        std::sort(ordered.begin(), ordered.end(), [&](const nc::Move32& a, const nc::Move32& b) {
            int sa = scoreMoveForOrder(a, 0, -1);
            int sb = scoreMoveForOrder(b, 0, -1);
            if (sa != sb) return sa > sb;
            return a.value() < b.value();
        });

        for (const auto& m : ordered) {
            state.doMove(m);
            int val = -qsearch(state, -beta, -alpha, qdepth - 1, ply + 1);
            state.undoMove();
            if (stats.aborted) return standPat;
            if (val >= beta) return beta;
            if (val > alpha) alpha = val;
        }
        return alpha;
    }

    int negamax(nc::State& state, int depth, int alpha, int beta, int ply,
                bool useTT, bool useQSearch, bool materialOnly, bool useMate1Ply) {
        stats.nodes++;
        if (stats.nodes >= stats.nodeBudget) {
            stats.aborted = true;
            return evalPosition(state, materialOnly);
        }

        if (ply > 0) {
            auto rep = state.getRepetitionStatus(false);
            if (rep == nc::RepetitionStatus::Repetition) return 0;
            if (rep == nc::RepetitionStatus::WinRepetition) return MATE_SCORE - ply;
            if (rep == nc::RepetitionStatus::LossRepetition) return -(MATE_SCORE - ply);
        }

        int origAlpha = alpha;
        uint64_t hash = state.getHash();
        uint32_t ttMove = 0;

        if (useTT) {
            const TTEntry& entry = tt[hash & TT_MASK];
            if (entry.flag != TT_NONE && entry.key == hash) {
                stats.ttHits++;
                ttMove = entry.bestMove;
                if (entry.depth >= depth) {
                    int s = entry.score;
                    if (s > MATE_SCORE - 1000) s -= ply;
                    else if (s < -(MATE_SCORE - 1000)) s += ply;
                    if (entry.flag == TT_EXACT) return s;
                    if (entry.flag == TT_LOWER && s > alpha) alpha = s;
                    else if (entry.flag == TT_UPPER && s < beta) beta = s;
                    if (alpha >= beta) return s;
                }
            }
        }

        if (useMate1Ply && depth >= 1 && !state.isInCheck()) {
            nc::Move32 mateMove = nshogi::solver::mate1ply::solve(state);
            if (!mateMove.isNone()) {
                return MATE_SCORE - (ply + 1);
            }
        }

        nc::MoveList moves = nc::MoveGenerator::generateLegalMoves<true>(state);
        if (moves.size() == 0) {
            return -(MATE_SCORE - ply);
        }

        if (depth <= 0 || ply >= MAX_PLY) {
            if (useQSearch && !state.isInCheck()) {
                return qsearch(state, alpha, beta, 2, ply);
            }
            return evalPosition(state, materialOnly);
        }

        std::vector<nc::Move32> ordered;
        ordered.reserve(moves.size());
        for (const auto& m : moves) ordered.push_back(m);
        std::sort(ordered.begin(), ordered.end(), [&](const nc::Move32& a, const nc::Move32& b) {
            int sa = scoreMoveForOrder(a, ttMove, ply);
            int sb = scoreMoveForOrder(b, ttMove, ply);
            if (sa != sb) return sa > sb;
            return a.value() < b.value();
        });

        int bestScore = -INF_SCORE;
        nc::Move32 bestMove = ordered[0];

        for (const auto& m : ordered) {
            state.doMove(m);
            int score = -negamax(state, depth - 1, -beta, -alpha, ply + 1,
                                 useTT, useQSearch, materialOnly, useMate1Ply);
            state.undoMove();
            if (stats.aborted) break;

            if (score > bestScore) {
                bestScore = score;
                bestMove = m;
            }
            if (score > alpha) alpha = score;
            if (alpha >= beta) {
                if (m.capturePieceType() == nc::PTK_Empty && ply >= 0 && ply < MAX_PLY) {
                    if (killers[ply][0] != m.value()) {
                        killers[ply][1] = killers[ply][0];
                        killers[ply][0] = m.value();
                    }
                }
                break;
            }
        }

        if (useTT && !stats.aborted) {
            TTEntry& entry = tt[hash & TT_MASK];
            int storeScore = bestScore;
            if (storeScore > MATE_SCORE - 1000) storeScore += ply;
            else if (storeScore < -(MATE_SCORE - 1000)) storeScore -= ply;
            entry.key = hash;
            entry.score = storeScore;
            entry.bestMove = bestMove.value();
            entry.depth = static_cast<int8_t>(depth);
            if (bestScore <= origAlpha) entry.flag = TT_UPPER;
            else if (bestScore >= beta) entry.flag = TT_LOWER;
            else entry.flag = TT_EXACT;
        }
        return bestScore;
    }

    nc::Move32 chooseBaselineGreedyD1(nc::State& state) {
        stats.aborted = false;
        nc::MoveList moves = nc::MoveGenerator::generateLegalMoves<true>(state);
        if (moves.size() == 0) return nc::Move32::MoveNone();

        std::vector<std::pair<std::string, nc::Move32>> cands;
        cands.reserve(moves.size());
        for (const auto& m : moves) cands.emplace_back(ns::move32ToSfen(m), m);
        std::sort(cands.begin(), cands.end(), [](const auto& a, const auto& b) {
            return a.first < b.first;
        });

        int bestScore = -INF_SCORE;
        nc::Move32 bestMove = cands[0].second;
        for (const auto& [s, m] : cands) {
            state.doMove(m);
            stats.nodes++;
            int val = 0;
            nc::MoveList reply = nc::MoveGenerator::generateLegalMoves<true>(state);
            if (reply.size() == 0) {
                val = MATE_SCORE - 1;
            } else {
                val = -evalPosition(state, /*materialOnly=*/true);
            }
            state.undoMove();
            if (val > bestScore) {
                bestScore = val;
                bestMove = m;
            }
        }
        return bestMove;
    }

    nc::Move32 chooseFixedAlphaBeta(nc::State& state, int depth) {
        stats.aborted = false;
        nc::MoveList moves = nc::MoveGenerator::generateLegalMoves<true>(state);
        if (moves.size() == 0) return nc::Move32::MoveNone();

        std::vector<std::pair<std::string, nc::Move32>> cands;
        cands.reserve(moves.size());
        for (const auto& m : moves) cands.emplace_back(ns::move32ToSfen(m), m);
        std::sort(cands.begin(), cands.end(), [](const auto& a, const auto& b) {
            return a.first < b.first;
        });

        int alpha = -INF_SCORE;
        int beta = INF_SCORE;
        int bestScore = -INF_SCORE;
        nc::Move32 bestMove = cands[0].second;

        for (const auto& [s, m] : cands) {
            state.doMove(m);
            int val = -negamax(state, depth - 1, -beta, -alpha, 1,
                               /*useTT=*/false, /*useQSearch=*/false,
                               /*materialOnly=*/false, /*useMate1Ply=*/false);
            state.undoMove();
            if (val > bestScore) {
                bestScore = val;
                bestMove = m;
            }
            if (val > alpha) alpha = val;
        }
        return bestMove;
    }

    nc::Move32 chooseTASIterativeDeepening(nc::State& state, int maxDepth, uint64_t perMoveBudget) {
        nc::MoveList moves = nc::MoveGenerator::generateLegalMoves<true>(state);
        if (moves.size() == 0) return nc::Move32::MoveNone();

        if (!state.isInCheck()) {
            nc::Move32 mateMove = nshogi::solver::mate1ply::solve(state);
            if (!mateMove.isNone()) {
                stats.nodes++;
                return mateMove;
            }
        }

        uint64_t startNodes = stats.nodes;
        stats.nodeBudget = startNodes + perMoveBudget;
        stats.aborted = false;

        std::vector<nc::Move32> rootMoves;
        rootMoves.reserve(moves.size());
        for (const auto& m : moves) rootMoves.push_back(m);
        std::sort(rootMoves.begin(), rootMoves.end(), [](const nc::Move32& a, const nc::Move32& b) {
            return ns::move32ToSfen(a) < ns::move32ToSfen(b);
        });

        nc::Move32 bestOverall = rootMoves[0];
        for (int d = 1; d <= maxDepth; ++d) {
            int alpha = -INF_SCORE;
            int beta = INF_SCORE;
            int iterBestScore = -INF_SCORE;
            nc::Move32 iterBestMove = bestOverall;
            std::vector<std::pair<int, nc::Move32>> scored;
            scored.reserve(rootMoves.size());

            auto it = std::find_if(rootMoves.begin(), rootMoves.end(),
                                   [&](const nc::Move32& m) { return m.value() == bestOverall.value(); });
            if (it != rootMoves.begin() && it != rootMoves.end()) {
                std::iter_swap(rootMoves.begin(), it);
            }

            bool completed = true;
            for (const auto& m : rootMoves) {
                state.doMove(m);
                int val = -negamax(state, d - 1, -beta, -alpha, 1,
                                   /*useTT=*/true, /*useQSearch=*/true,
                                   /*materialOnly=*/false, /*useMate1Ply=*/true);
                state.undoMove();
                if (stats.aborted) {
                    completed = false;
                    break;
                }
                scored.emplace_back(val, m);
                if (val > iterBestScore) {
                    iterBestScore = val;
                    iterBestMove = m;
                }
                if (val > alpha) alpha = val;
            }

            if (completed && !scored.empty()) {
                bestOverall = iterBestMove;
                std::stable_sort(scored.begin(), scored.end(),
                                 [](const auto& a, const auto& b) { return a.first > b.first; });
                for (size_t i = 0; i < scored.size(); ++i) rootMoves[i] = scored[i].second;
                if (iterBestScore > MATE_SCORE - 100) {
                    break;
                }
            } else {
                break;
            }
        }
        stats.nodeBudget = std::numeric_limits<uint64_t>::max();
        return bestOverall;
    }
};

struct ActionRecord {
    int ply;
    std::string side;
    std::string usi;
    bool drop;
    bool promote;
    std::string piece;
    std::string capture;
};

static std::string pieceTypeStr(nc::PieceTypeKind pt) {
    if (pt == nc::PTK_Empty) return "";
    return ns::pieceToSfen(nc::makePiece(nc::Black, pt));
}

int main(int argc, char** argv) {
    std::string sfen;
    std::string agent = "baseline";
    int tasDepth = 4;
    int oppDepth = 2;
    int maxPlies = 32;
    uint64_t nodeBudget = 120000;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--sfen" && i + 1 < argc) sfen = argv[++i];
        else if (arg == "--agent" && i + 1 < argc) agent = argv[++i];
        else if (arg == "--tas-depth" && i + 1 < argc) tasDepth = std::atoi(argv[++i]);
        else if (arg == "--opp-depth" && i + 1 < argc) oppDepth = std::atoi(argv[++i]);
        else if (arg == "--max-plies" && i + 1 < argc) maxPlies = std::atoi(argv[++i]);
        else if (arg == "--node-budget" && i + 1 < argc) nodeBudget = std::strtoull(argv[++i], nullptr, 10);
    }

    if (sfen.empty()) {
        std::cerr << "Error: --sfen is required\n";
        return 1;
    }

    nc::initializer::initializeAll();
    nc::State state = ns::StateBuilder::newState(sfen);
    nc::Color heroColor = state.getSideToMove();

    SearchEngine heroEngine;
    SearchEngine oppEngine;
    heroEngine.stats.nodeBudget = std::numeric_limits<uint64_t>::max();
    oppEngine.stats.nodeBudget = std::numeric_limits<uint64_t>::max();

    std::vector<ActionRecord> actions;
    std::unordered_map<uint64_t, int> seen;
    seen[state.getHash()] = 1;

    std::string outcome = "draw";
    std::string endReason = "max_plies";

    auto t0 = std::chrono::steady_clock::now();

    for (int ply = 1; ply <= maxPlies; ++ply) {
        nc::MoveList legal = nc::MoveGenerator::generateLegalMoves<true>(state);
        if (legal.size() == 0) {
            outcome = (state.getSideToMove() == heroColor) ? "loss" : "win";
            endReason = "checkmate";
            break;
        }

        nc::Color stm = state.getSideToMove();
        nc::Move32 chosen = nc::Move32::MoveNone();
        if (stm == heroColor) {
            if (agent == "baseline") {
                chosen = heroEngine.chooseBaselineGreedyD1(state);
            } else {
                chosen = heroEngine.chooseTASIterativeDeepening(state, tasDepth, nodeBudget);
            }
        } else {
            chosen = oppEngine.chooseFixedAlphaBeta(state, oppDepth);
        }

        if (chosen.isNone()) {
            outcome = (stm == heroColor) ? "loss" : "win";
            endReason = "no_move";
            break;
        }

        ActionRecord rec;
        rec.ply = ply;
        rec.side = (stm == nc::Black) ? "black" : "white";
        rec.usi = ns::move32ToSfen(chosen);
        rec.drop = chosen.drop();
        rec.promote = chosen.promote();
        rec.piece = pieceTypeStr(chosen.pieceType());
        rec.capture = pieceTypeStr(chosen.capturePieceType());
        actions.push_back(rec);

        state.doMove(chosen);

        uint64_t h = state.getHash();
        seen[h]++;
        if (seen[h] >= 4) {
            outcome = "draw";
            endReason = "fourfold_repetition";
            break;
        }
        auto rep = state.getRepetitionStatus(true);
        if (rep == nc::RepetitionStatus::WinRepetition) {
            outcome = (state.getSideToMove() == heroColor) ? "win" : "loss";
            endReason = "perpetual_check";
            break;
        } else if (rep == nc::RepetitionStatus::LossRepetition) {
            outcome = (state.getSideToMove() == heroColor) ? "loss" : "win";
            endReason = "perpetual_check";
            break;
        }
        if (state.canDeclare()) {
            outcome = (state.getSideToMove() == heroColor) ? "win" : "loss";
            endReason = "nyugyoku_declaration";
            break;
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    double elapsedMs = std::chrono::duration<double, std::milli>(t1 - t0).count();

    std::string finalSfen = ns::stateToSfen(state);
    int matDiff = pieceMaterialDiffBlack(state.getPosition());
    if (heroColor == nc::White) matDiff = -matDiff;

    std::cout << "{\n";
    std::cout << "  \"initial_sfen\": \"" << jsonEscape(sfen) << "\",\n";
    std::cout << "  \"final_sfen\": \"" << jsonEscape(finalSfen) << "\",\n";
    std::cout << "  \"hero_color\": \"" << (heroColor == nc::Black ? "black" : "white") << "\",\n";
    std::cout << "  \"agent\": \"" << jsonEscape(agent) << "\",\n";
    std::cout << "  \"outcome\": \"" << outcome << "\",\n";
    std::cout << "  \"end_reason\": \"" << endReason << "\",\n";
    std::cout << "  \"plies\": " << actions.size() << ",\n";
    std::cout << "  \"final_material_diff\": " << matDiff << ",\n";
    std::cout << "  \"search_nodes\": " << heroEngine.stats.nodes << ",\n";
    std::cout << "  \"tt_hits\": " << heroEngine.stats.ttHits << ",\n";
    std::cout << "  \"elapsed_ms\": " << std::fixed << std::setprecision(2) << elapsedMs << ",\n";
    std::cout << "  \"actions\": [\n";
    for (size_t i = 0; i < actions.size(); ++i) {
        const auto& a = actions[i];
        std::cout << "    {\"ply\": " << a.ply
                  << ", \"side\": \"" << a.side
                  << "\", \"usi\": \"" << jsonEscape(a.usi)
                  << "\", \"drop\": " << (a.drop ? "true" : "false")
                  << ", \"promote\": " << (a.promote ? "true" : "false")
                  << ", \"piece\": \"" << jsonEscape(a.piece)
                  << "\", \"capture\": " << (a.capture.empty() ? "null" : ("\"" + jsonEscape(a.capture) + "\""))
                  << "}" << (i + 1 < actions.size() ? "," : "") << "\n";
    }
    std::cout << "  ]\n";
    std::cout << "}\n";
    return 0;
}
