#include <algorithm>
#include <chrono>
#include <iostream>
#include <map>
#include <memory>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

#include "Algorithm/AStar.hpp"
#include "Algorithm/BeamSearch.hpp"
#include "Metric/BlockingHeuristic.hpp"
#include "Metric/ManhattanHeuristic.hpp"
#include "Model/Board.hpp"
#include "Model/Piece.hpp"
#include "Model/State.hpp"

struct PuzzleDef {
  std::string id;
  std::string tier;
  std::string description;
  int width;
  int height;
  int exitRow0;  // 0-indexed row on right edge (exit at x=width+1, y=exitRow0+1)
  std::vector<std::string> rows;
};

static std::vector<PuzzleDef> getPuzzles() {
  return {
      {"p01_easy_clear",
       "easy",
       "Single vertical blocker clear to right exit",
       6,
       6,
       2,
       {
           "......",
           "...A..",
           "PP.A..",
           "......",
           "......",
           "......",
       }},
      {"p02_easy_double",
       "easy",
       "Two vertical blockers with simple horizontal stop",
       6,
       6,
       2,
       {
           "..A...",
           "..A.B.",
           "PP..B.",
           "..C...",
           "..C.DD",
           "......",
       }},
      {"p03_medium_shift",
       "medium",
       "Three-car chain requiring vertical clearance before horizontal slide",
       6,
       6,
       2,
       {
           "..AA.B",
           "...C.B",
           "PP.C.B",
           "...D..",
           "...D..",
           "..EE..",
       }},
      {"p04_medium_jam",
       "medium",
       "Classic beginner-medium jam with 8 cars",
       6,
       6,
       2,
       {
           "AA...B",
           "..C..B",
           "PPC..D",
           "..EE.D",
           "F...GG",
           "F.HHH.",
       }},
      {"p05_medium_gate",
       "medium",
       "Twin 3-cell vertical gates guarding right exit corridor",
       6,
       6,
       2,
       {
           ".AA.BB",
           "..C.D.",
           "PPC.D.",
           "..C.D.",
           "E.FF..",
           "E..GG.",
       }},
      {"p06_hard_tc1",
       "hard",
       "Upstream test/input/tc1.txt benchmark (12 cars)",
       6,
       6,
       2,
       {
           "AAB..F",
           "..BCDF",
           "GPPCDF",
           "GH.III",
           "GHJ...",
           "LLJMM.",
       }},
      {"p07_hard_classic",
       "hard",
       "Classic Rush Hour multi-blocker shuffle (9 cars)",
       6,
       6,
       2,
       {
           "AA.B.C",
           "..DB.C",
           "PPDB.C",
           "......",
           "F.GEE.",
           "F.GHH.",
       }},
      {"p08_hard_gridlock",
       "hard",
       "Dense 11-car Rush Hour gridlock with interlocking trucks",
       6,
       6,
       2,
       {
           "AAB..C",
           "D.B..C",
           "DPPE.C",
           "F..EGG",
           "F.H.I.",
           "JJH.I.",
       }},
  };
}

static std::string jsonEscape(const std::string& s) {
  std::string out;
  for (char c : s) {
    if (c == '\\') out += "\\\\";
    else if (c == '"') out += "\\\"";
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else if (c == '\t') out += "\\t";
    else out += c;
  }
  return out;
}

static std::string boardToStr(const Board& b) {
  std::ostringstream oss;
  for (int y = 0; y < b.getHeight(); ++y) {
    if (y > 0) oss << '\n';
    for (int x = 0; x < b.getWidth(); ++x) {
      oss << b.getPosition(x, y);
    }
  }
  return oss.str();
}

static void buildBoardAndPieces(const PuzzleDef& puz, Board& board,
                                std::vector<Piece>& pieces) {
  if ((int)puz.rows.size() != puz.height) {
    throw std::runtime_error("Row count mismatch in " + puz.id);
  }
  board = Board(puz.width + 2, puz.height + 2);
  int exitX = puz.width + 1;
  int exitY = puz.exitRow0 + 1;
  board.setExit(exitX, exitY);
  board.setPosition(exitX, exitY, EXIT_SYMBOL);

  std::map<char, std::vector<std::pair<int, int>>> cellsBySym;
  for (int y = 0; y < puz.height; ++y) {
    if ((int)puz.rows[y].size() != puz.width) {
      throw std::runtime_error("Col count mismatch in " + puz.id);
    }
    for (int x = 0; x < puz.width; ++x) {
      char c = puz.rows[y][x];
      board.setPosition(x + 1, y + 1, c);
      if (c != EMPTY_SYMBOL && c != EXIT_SYMBOL && c != WALL_SYMBOL) {
        cellsBySym[c].emplace_back(x + 1, y + 1);
      }
    }
  }

  pieces.clear();
  auto addPiece = [&](char sym, const std::vector<std::pair<int, int>>& cells) {
    if (cells.size() < 2) {
      throw std::runtime_error(std::string("Piece too small: ") + sym +
                               " in " + puz.id);
    }
    bool sameY = true, sameX = true;
    int minX = cells[0].first, maxX = cells[0].first;
    int minY = cells[0].second, maxY = cells[0].second;
    for (auto [x, y] : cells) {
      if (y != cells[0].second) sameY = false;
      if (x != cells[0].first) sameX = false;
      minX = std::min(minX, x);
      maxX = std::max(maxX, x);
      minY = std::min(minY, y);
      maxY = std::max(maxY, y);
    }
    if (!sameX && !sameY) {
      throw std::runtime_error(std::string("Piece not linear: ") + sym +
                               " in " + puz.id);
    }
    Orientation orient = sameY ? HORIZONTAL : VERTICAL;
    int len = sameY ? (maxX - minX + 1) : (maxY - minY + 1);
    if (len != (int)cells.size()) {
      throw std::runtime_error(std::string("Piece non-contiguous: ") + sym +
                               " in " + puz.id);
    }
    pieces.emplace_back(sym, minX, minY, len, orient, sym == PRIMARY_PIECE_SYMBOL);
  };

  if (!cellsBySym.count(PRIMARY_PIECE_SYMBOL)) {
    throw std::runtime_error("Missing P piece in " + puz.id);
  }
  addPiece(PRIMARY_PIECE_SYMBOL, cellsBySym[PRIMARY_PIECE_SYMBOL]);
  for (const auto& kv : cellsBySym) {
    if (kv.first == PRIMARY_PIECE_SYMBOL) continue;
    addPiece(kv.first, kv.second);
  }
}

int main(int argc, char** argv) {
  std::string levelId, mode;
  bool listMode = false;
  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    if (arg == "--list") {
      listMode = true;
    } else if (arg == "--level" && i + 1 < argc) {
      levelId = argv[++i];
    } else if (arg == "--mode" && i + 1 < argc) {
      mode = argv[++i];
    }
  }

  auto puzzles = getPuzzles();
  if (listMode) {
    for (const auto& p : puzzles) {
      std::cout << p.id << " " << p.tier << "\n";
    }
    return 0;
  }

  const PuzzleDef* target = nullptr;
  for (const auto& p : puzzles) {
    if (p.id == levelId) {
      target = &p;
      break;
    }
  }
  if (!target) {
    std::cerr << "Unknown level: " << levelId << "\n";
    return 2;
  }

  Board initialBoard;
  std::vector<Piece> initialPieces;
  buildBoardAndPieces(*target, initialBoard, initialPieces);

  std::unique_ptr<Algorithm> algo;
  if (mode == "baseline_beam_w2") {
    algo = std::make_unique<BeamSearch>(std::make_shared<ManhattanHeuristic>(), 2);
  } else if (mode == "tas_upstream_astar") {
    algo = std::make_unique<AStar>(std::make_shared<BlockingHeuristic>());
  } else {
    std::cerr << "Unknown mode: " << mode << "\n";
    return 2;
  }

  // Silence upstream console output while solving.
  std::ostringstream devnull;
  std::streambuf* oldCout = std::cout.rdbuf(devnull.rdbuf());
  auto t0 = std::chrono::steady_clock::now();
  State goalState = algo->solve(initialBoard, initialPieces);
  auto t1 = std::chrono::steady_clock::now();
  std::cout.rdbuf(oldCout);

  long long elapsedUs =
      std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();
  int nodesExpanded = algo->getNodeVisitedCount();

  // Check solved strictly against exit cell.
  bool solved = false;
  auto [ex, ey] = goalState.board.getExit();
  for (const Piece& pc : goalState.pieces) {
    if (pc.isPrimary()) {
      for (auto [cx, cy] : pc.getOccupiedCells()) {
        if (cx == ex && cy == ey) solved = true;
      }
    }
  }

  std::string initStr = boardToStr(initialBoard);
  std::string finalStr = boardToStr(goalState.board);

  std::cout << "{\n";
  std::cout << "  \"level_id\": \"" << jsonEscape(target->id) << "\",\n";
  std::cout << "  \"tier\": \"" << jsonEscape(target->tier) << "\",\n";
  std::cout << "  \"description\": \"" << jsonEscape(target->description) << "\",\n";
  std::cout << "  \"width\": " << target->width << ",\n";
  std::cout << "  \"height\": " << target->height << ",\n";
  std::cout << "  \"exit_x\": " << ex << ",\n";
  std::cout << "  \"exit_y\": " << ey << ",\n";
  std::cout << "  \"num_cars\": " << initialPieces.size() << ",\n";
  std::cout << "  \"mode\": \"" << jsonEscape(mode) << "\",\n";
  std::cout << "  \"solved\": " << (solved ? "true" : "false") << ",\n";
  std::cout << "  \"moves\": " << goalState.path.size() << ",\n";
  std::cout << "  \"nodes_expanded\": " << nodesExpanded << ",\n";
  std::cout << "  \"elapsed_us\": " << elapsedUs << ",\n";
  std::cout << "  \"initial_board_str\": \"" << jsonEscape(initStr) << "\",\n";
  std::cout << "  \"final_board_str\": \"" << jsonEscape(finalStr) << "\",\n";
  std::cout << "  \"pieces\": [";
  for (size_t i = 0; i < initialPieces.size(); ++i) {
    const Piece& pc = initialPieces[i];
    if (i > 0) std::cout << ",";
    std::cout << "{\"symbol\":\"" << pc.getSymbol() << "\",\"x\":" << pc.getX()
              << ",\"y\":" << pc.getY() << ",\"len\":" << pc.getLength()
              << ",\"orient\":\"" << (pc.getOrientation() == HORIZONTAL ? "H" : "V")
              << "\",\"primary\":" << (pc.isPrimary() ? "true" : "false") << "}";
  }
  std::cout << "],\n";
  std::cout << "  \"actions\": [";
  for (size_t i = 0; i < goalState.path.size(); ++i) {
    if (i > 0) std::cout << ",";
    std::cout << "\"" << jsonEscape(goalState.path[i]) << "\"";
  }
  std::cout << "]\n";
  std::cout << "}\n";
  return 0;
}
