#include <algorithm>
#include <array>
#include <cstdint>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "Position.hpp"
#include "Solver.hpp"

using GameSolver::Connect4::Position;
using GameSolver::Connect4::Solver;

namespace {

constexpr int W = Position::WIDTH;
constexpr int H = Position::HEIGHT;
constexpr int CENTER_ORDER[W] = {3, 4, 2, 5, 1, 6, 0};

struct PosSpec {
  const char* id;
  const char* desc;
  const char* seq; // 1-based column digits, even length -> Player 1 (agent) to move
};

// 8 diverse deterministic Connect 4 positions (16-22 plies, all verified valid and !canWinNext())
const std::vector<PosSpec> kPositions = {
    {"pos01_center_stack_draw", "Balanced center-column battle with theoretical draw", "4433554226635174"},
    {"pos02_center_stack_win", "Center-column attack with open flanking wings", "4433554226613547"},
    {"pos03_right_wing_defense", "Right-wing pressure with staggered center heights", "4455664356473524"},
    {"pos04_diag_weave_a", "Low-profile diagonal threat weaving across columns 2-6", "3454352463524631"},
    {"pos05_diag_weave_b", "Mirror-shifted diagonal weave with edge tension", "3454352463521742"},
    {"pos06_flat_midgame", "Broad flat base spanning all 7 columns", "1234567123456726"},
    {"pos07_low_tactic", "Alternating-column low tactical structure", "1357246135724642"},
    {"pos08_endgame_fork", "Deep 22-ply tactical fork endgame", "4433554226635417352461"},
};

struct BoardTracker {
  // cells[row][col], row 0 = bottom, row H-1 = top; 0=empty, 1=agent(X), 2=opp(O)
  int cells[H][W] = {};
  int heights[W] = {};
  int moves = 0;

  void apply(int col, int player) {
    int r = heights[col];
    cells[r][col] = player;
    heights[col]++;
    moves++;
  }

  std::string serialize() const {
    std::string out;
    out.reserve(H * (W + 1));
    for (int r = H - 1; r >= 0; --r) {
      for (int c = 0; c < W; ++c) {
        if (cells[r][c] == 1) out.push_back('X');
        else if (cells[r][c] == 2) out.push_back('O');
        else out.push_back('.');
      }
      if (r > 0) out.push_back('/');
    }
    return out;
  }
};

static int center_bonus(int col) {
  return 3 - std::abs(col - 3);
}

static int eval_opp_immediate_threats(const Position& P, int col) {
  Position P2(P);
  P2.playCol(col);
  int opp_threats = 0;
  for (int c = 0; c < W; ++c) {
    if (P2.canPlay(c) && P2.isWinningMove(c)) {
      opp_threats++;
    }
  }
  return opp_threats;
}

static int choose_baseline_greedy(const Position& P, uint64_t& nodes_out) {
  nodes_out++;
  // 1. Immediate win
  for (int i = 0; i < W; ++i) {
    int c = CENTER_ORDER[i];
    if (P.canPlay(c) && P.isWinningMove(c)) {
      return c;
    }
  }
  // 2. Forced block if opponent can win next turn
  Position::position_t non_losing = P.possibleNonLosingMoves();
  if (non_losing != 0) {
    int best_c = -1;
    int best_val = -1000000;
    for (int c = 0; c < W; ++c) {
      if (!P.canPlay(c)) continue;
      if ((non_losing & Position::column_mask(c)) == 0) continue;
      nodes_out++;
      int val = -eval_opp_immediate_threats(P, c) * 10;
      if (val > best_val) {
        best_val = val;
        best_c = c;
      }
    }
    if (best_c >= 0) return best_c;
  }
  // 3. Fallback: first playable column left-to-right
  for (int c = 0; c < W; ++c) {
    if (P.canPlay(c)) return c;
  }
  return -1;
}

static int choose_opp_tactical(const Position& P, uint64_t& nodes_out) {
  nodes_out++;
  // 1. Immediate win
  for (int i = 0; i < W; ++i) {
    int c = CENTER_ORDER[i];
    if (P.canPlay(c) && P.isWinningMove(c)) {
      return c;
    }
  }
  // 2. Non-losing moves with center preference + threat avoidance
  Position::position_t non_losing = P.possibleNonLosingMoves();
  int best_c = -1;
  int best_val = -1000000;
  for (int i = 0; i < W; ++i) {
    int c = CENTER_ORDER[i];
    if (!P.canPlay(c)) continue;
    bool is_safe = (non_losing & Position::column_mask(c)) != 0;
    nodes_out++;
    Position P2(P);
    P2.playCol(c);
    int opp_win_threats = 0;
    int self_followup_wins = 0;
    for (int c2 = 0; c2 < W; ++c2) {
      if (!P2.canPlay(c2)) continue;
      if (P2.isWinningMove(c2)) {
        opp_win_threats++;
      } else {
        Position P3(P2);
        P3.playCol(c2);
        for (int c3 = 0; c3 < W; ++c3) {
          if (P3.canPlay(c3) && P3.isWinningMove(c3)) {
            self_followup_wins++;
            break;
          }
        }
      }
    }
    int val = (is_safe ? 1000 : 0) - opp_win_threats * 100 + self_followup_wins * 12 + center_bonus(c) * 5;
    if (val > best_val) {
      best_val = val;
      best_c = c;
    }
  }
  return best_c;
}

static int choose_exact_solver(const Position& P, Solver& solver, bool weak, int& chosen_score, uint64_t& nodes_out) {
  solver.reset();
  std::vector<int> scores = solver.analyze(P, weak);
  nodes_out += static_cast<uint64_t>(solver.getNodeCount());
  int best_c = -1;
  int best_s = -10000;
  for (int i = 0; i < W; ++i) {
    int c = CENTER_ORDER[i];
    if (!P.canPlay(c)) continue;
    if (scores[c] == Solver::INVALID_MOVE) continue;
    if (scores[c] > best_s) {
      best_s = scores[c];
      best_c = c;
    }
  }
  chosen_score = best_s;
  return best_c;
}

static std::string json_escape(const std::string& s) {
  std::string out;
  out.reserve(s.size());
  for (char ch : s) {
    if (ch == '\\' || ch == '"') {
      out.push_back('\\');
      out.push_back(ch);
    } else if (ch == '\n') {
      out += "\\n";
    } else {
      out.push_back(ch);
    }
  }
  return out;
}

} // namespace

int main(int argc, char** argv) {
  if (argc < 3) {
    std::cerr << "Usage: " << argv[0] << " <pos_id|probe> <baseline_greedy_1ply|exact_solver|weak_solver>\n";
    return 2;
  }

  std::string pos_id = argv[1];
  std::string agent_policy = argv[2];

  if (pos_id == "probe") {
    Solver solver;
    for (const auto& spec : kPositions) {
      Position P;
      unsigned int played = P.play(spec.seq);
      bool valid = (played == std::string(spec.seq).size());
      if (!valid) {
        std::cout << spec.id << " INVALID at " << played << "/" << std::string(spec.seq).size() << "\n";
        continue;
      }
      solver.reset();
      int s = solver.solve(P, false);
      std::cout << spec.id << " plies=" << played << " exact_score=" << s
                << " nodes=" << solver.getNodeCount() << "\n";
    }
    return 0;
  }

  const PosSpec* spec = nullptr;
  for (const auto& p : kPositions) {
    if (pos_id == p.id) {
      spec = &p;
      break;
    }
  }
  if (!spec) {
    std::cerr << "Unknown pos_id: " << pos_id << "\n";
    return 3;
  }

  Position P;
  BoardTracker board;
  std::string seq = spec->seq;
  for (size_t i = 0; i < seq.size(); ++i) {
    int col = seq[i] - '1';
    if (col < 0 || col >= W || !P.canPlay(col) || P.isWinningMove(col)) {
      std::cerr << "Invalid opening sequence at idx " << i << " for " << pos_id << "\n";
      return 4;
    }
    int player = (i % 2 == 0) ? 1 : 2;
    P.playCol(col);
    board.apply(col, player);
  }

  Solver solver;
  std::vector<int> actions;
  std::vector<int> move_players;
  std::vector<int> move_scores;
  std::vector<uint64_t> move_nodes;

  uint64_t total_nodes_agent = 0;
  uint64_t total_nodes_opp = 0;
  int winner = 0; // 0=draw, 1=agent(X), 2=opp(O)
  int current_player = (seq.size() % 2 == 0) ? 1 : 2;
  int max_moves = W * H - static_cast<int>(seq.size());

  for (int step = 0; step < max_moves; ++step) {
    int col = -1;
    int score = 0;
    uint64_t step_nodes = 0;

    if (current_player == 1) {
      if (agent_policy == "baseline_greedy_1ply") {
        col = choose_baseline_greedy(P, step_nodes);
      } else if (agent_policy == "exact_solver") {
        col = choose_exact_solver(P, solver, false, score, step_nodes);
      } else if (agent_policy == "weak_solver") {
        col = choose_exact_solver(P, solver, true, score, step_nodes);
      } else {
        std::cerr << "Unknown policy: " << agent_policy << "\n";
        return 5;
      }
      total_nodes_agent += step_nodes;
    } else {
      col = choose_opp_tactical(P, step_nodes);
      total_nodes_opp += step_nodes;
    }

    if (col < 0 || !P.canPlay(col)) {
      break;
    }

    bool win_now = P.isWinningMove(col);
    actions.push_back(col + 1); // 1-based column action matching upstream notation
    move_players.push_back(current_player);
    move_scores.push_back(score);
    move_nodes.push_back(step_nodes);

    board.apply(col, current_player);
    if (win_now) {
      winner = current_player;
      break;
    }
    P.playCol(col);
    if (board.moves >= W * H) {
      winner = 0;
      break;
    }
    current_player = (current_player == 1) ? 2 : 1;
  }

  std::string outcome = (winner == 1) ? "win" : ((winner == 2) ? "loss" : "draw");
  int final_score = (winner == 1) ? 100 : ((winner == 2) ? -100 : 0);
  bool solved = (winner == 1);

  std::cout << "{";
  std::cout << "\"pos_id\":\"" << json_escape(spec->id) << "\",";
  std::cout << "\"pos_desc\":\"" << json_escape(spec->desc) << "\",";
  std::cout << "\"opening_seq\":\"" << json_escape(seq) << "\",";
  std::cout << "\"opening_plies\":" << seq.size() << ",";
  std::cout << "\"board_width\":" << W << ",";
  std::cout << "\"board_height\":" << H << ",";
  std::cout << "\"winner\":" << winner << ",";
  std::cout << "\"outcome\":\"" << outcome << "\",";
  std::cout << "\"solved\":" << (solved ? "true" : "false") << ",";
  std::cout << "\"final_score\":" << final_score << ",";
  std::cout << "\"frames_or_moves\":" << actions.size() << ",";
  std::cout << "\"total_nodes_agent\":" << total_nodes_agent << ",";
  std::cout << "\"total_nodes_opp\":" << total_nodes_opp << ",";
  std::cout << "\"final_board\":\"" << json_escape(board.serialize()) << "\",";

  std::cout << "\"actions\":[";
  for (size_t i = 0; i < actions.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << actions[i];
  }
  std::cout << "],";

  std::cout << "\"move_players\":[";
  for (size_t i = 0; i < move_players.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << move_players[i];
  }
  std::cout << "],";

  std::cout << "\"move_scores\":[";
  for (size_t i = 0; i < move_scores.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << move_scores[i];
  }
  std::cout << "],";

  std::cout << "\"move_nodes\":[";
  for (size_t i = 0; i < move_nodes.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << move_nodes[i];
  }
  std::cout << "]}\n";
  return 0;
}
