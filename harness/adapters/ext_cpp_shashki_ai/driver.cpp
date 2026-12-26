#include <algorithm>
#include <chrono>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#include "board.h"
#include "game_history.h"
#include "valuation.h"

using namespace shashki;

namespace {

constexpr int INF = 100000000;
constexpr int WIN_SCORE = 1000000;
constexpr int MAX_PLIES = 180;

struct PositionSpec {
  const char* id;
  int seed;
  Slice bk;
  Slice wt;
  bool blacks_turn;
  bool tas_is_black;
};

static Slice make_slice(const std::vector<int>& men, const std::vector<int>& kings = {}) {
  Slice s = 0;
  for (int sq : men) SET_64(s, static_cast<uint_fast8_t>(sq));
  for (int sq : kings) SET_64(s, static_cast<uint_fast8_t>(sq + 32));
  return s;
}

static std::vector<PositionSpec> get_positions() {
  std::vector<PositionSpec> ps;
  // 1. Standard Russian Checkers opening (white to move, TAS plays white)
  ps.push_back({"pos01_std_open", 101, 4095UL, 4095UL << 20, false, false});

  // 2. Standard opening, TAS plays black (white to move first)
  ps.push_back({"pos02_open_black", 202, 4095UL, 4095UL << 20, false, true});

  // 3. Asymmetric center battle (9v9)
  ps.push_back({
      "pos03_center_mid", 303,
      make_slice({0, 1, 2, 4, 5, 6, 8, 9, 13}),
      make_slice({17, 18, 20, 21, 22, 24, 25, 29, 30}),
      false, false
  });

  // 4. Tactical midgame (8v8, close contact)
  ps.push_back({
      "pos04_tactical_mid", 404,
      make_slice({1, 2, 5, 6, 9, 10, 13, 14}),
      make_slice({17, 18, 21, 22, 25, 26, 29, 30}),
      false, false
  });

  // 5. Promotion race (7v7, advanced men)
  ps.push_back({
      "pos05_promo_race", 505,
      make_slice({2, 3, 6, 11, 14, 19, 23}),
      make_slice({8, 12, 16, 21, 25, 28, 30}),
      false, false
  });

  // 6. King duel (1K + 4M vs 1K + 4M)
  ps.push_back({
      "pos06_king_duel", 606,
      make_slice({1, 5, 10, 15}, {18}),
      make_slice({16, 21, 26, 30}, {13}),
      false, false
  });

  // 7. Endgame (1K + 2M vs 1K + 2M)
  ps.push_back({
      "pos07_endgame", 707,
      make_slice({3, 11}, {17}),
      make_slice({20, 28}, {14}),
      false, false
  });

  // 8. Flank imbalance (8v8, black to move, TAS plays black)
  ps.push_back({
      "pos08_flank_black", 808,
      make_slice({0, 3, 4, 7, 8, 11, 12, 15}),
      make_slice({16, 19, 20, 23, 24, 27, 28, 31}),
      true, true
  });

  return ps;
}

static inline int material_margin_for_black(const Slice& bk, const Slice& wt) {
  const int b = __builtin_popcount(get_men_32(bk)) + 2 * __builtin_popcount(get_kings_32(bk));
  const int w = __builtin_popcount(get_men_32(wt)) + 2 * __builtin_popcount(get_kings_32(wt));
  return b - w;
}

static int eval_material(const Slice& bk, const Slice& wt) {
  const int bm = __builtin_popcount(get_men_32(bk));
  const int bK = __builtin_popcount(get_kings_32(bk));
  const int wm = __builtin_popcount(get_men_32(wt));
  const int wK = __builtin_popcount(get_kings_32(wt));
  if (bm + bK == 0) return -WIN_SCORE;
  if (wm + wK == 0) return WIN_SCORE;
  return (bm + 3 * bK) - (wm + 3 * wK);
}

static int eval_positional(const Slice& bk, const Slice& wt) {
  uint32_t bm = get_men_32(bk);
  uint32_t bK = get_kings_32(bk);
  uint32_t wm = get_men_32(wt);
  uint32_t wK = get_kings_32(wt);

  int bcnt = __builtin_popcount(bm) + __builtin_popcount(bK);
  int wcnt = __builtin_popcount(wm) + __builtin_popcount(wK);
  if (bcnt == 0) return -WIN_SCORE;
  if (wcnt == 0) return WIN_SCORE;

  int score = 0;
  // Material + advancement + center control + back-rank guard
  for (int sq = 0; sq < 32; ++sq) {
    int r = sq / 4;
    int c = sq % 4;
    bool center = (r >= 2 && r <= 5 && (c == 1 || c == 2));
    if ((bm >> sq) & 1U) {
      score += 100 + r * 6 + (center ? 12 : 0) + (r == 0 ? 10 : 0);
    }
    if ((bK >> sq) & 1U) {
      score += 340 + (center ? 15 : 0);
    }
    if ((wm >> sq) & 1U) {
      score -= 100 + (7 - r) * 6 + (center ? 12 : 0) + (r == 7 ? 10 : 0);
    }
    if ((wK >> sq) & 1U) {
      score -= 340 + (center ? 15 : 0);
    }
  }
  return score;
}

static void collect_capture_chains(const Slice& bk, const Slice& wt, Loc from,
                                   std::vector<Move>& cur,
                                   std::vector<std::tuple<Slice, Slice, std::vector<Move>>>& out) {
  auto next = valid_capturing_moves_from(bk, wt, from);
  if (next.empty()) {
    out.emplace_back(bk, wt, cur);
    return;
  }
  for (Move mv : next) {
    Slice nbk = bk, nwt = wt;
    do_move(nbk, nwt, mv);
    cur.push_back(mv);
    collect_capture_chains(nbk, nwt, get_to(mv), cur, out);
    cur.pop_back();
  }
}

using TurnSeq = std::tuple<Slice, Slice, std::vector<Move>>;

static std::vector<TurnSeq> generate_turn_sequences(const Slice& bk, const Slice& wt,
                                                    bool blacks_turn) {
  std::vector<TurnSeq> seqs;
  auto moves = valid_moves(bk, wt, blacks_turn);
  for (Move mv : moves) {
    Slice nbk = bk, nwt = wt;
    bool cap = do_move(nbk, nwt, mv);
    std::vector<Move> cur{mv};
    if (cap) {
      collect_capture_chains(nbk, nwt, get_to(mv), cur, seqs);
    } else {
      seqs.emplace_back(nbk, nwt, std::move(cur));
    }
  }
  return seqs;
}

static int negamax(const Slice& bk, const Slice& wt, int depth, int alpha, int beta,
                   int color, bool use_pos_eval, uint64_t& nodes) {
  ++nodes;
  bool blacks_turn = (color == 1);
  auto moves = valid_moves(bk, wt, blacks_turn);
  if (moves.empty()) {
    // Side to move has no legal moves -> loses
    return -WIN_SCORE - depth;
  }
  if (depth == 0) {
    int e = use_pos_eval ? eval_positional(bk, wt) : eval_material(bk, wt);
    return color * e;
  }

  int best = -INF;
  for (Move mv : moves) {
    Slice nbk = bk, nwt = wt;
    bool cap = do_move(nbk, nwt, mv);
    if (cap) {
      std::vector<Move> cur{mv};
      std::vector<TurnSeq> ends;
      collect_capture_chains(nbk, nwt, get_to(mv), cur, ends);
      for (const auto& e : ends) {
        int val = -negamax(std::get<0>(e), std::get<1>(e), depth - 1, -beta, -alpha,
                           -color, use_pos_eval, nodes);
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (alpha >= beta) return best;
      }
    } else {
      int val = -negamax(nbk, nwt, depth - 1, -beta, -alpha, -color, use_pos_eval, nodes);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) return best;
    }
  }
  return best;
}

static std::vector<Move> pick_best_sequence(const Slice& bk, const Slice& wt, bool blacks_turn,
                                            int depth, bool use_pos_eval, uint64_t& nodes) {
  auto seqs = generate_turn_sequences(bk, wt, blacks_turn);
  if (seqs.empty()) return {};
  int color = blacks_turn ? 1 : -1;
  int alpha = -INF;
  int beta = INF;
  int best_val = -INF;
  size_t best_idx = 0;

  for (size_t i = 0; i < seqs.size(); ++i) {
    int val = -negamax(std::get<0>(seqs[i]), std::get<1>(seqs[i]),
                       std::max(0, depth - 1), -beta, -alpha, -color,
                       use_pos_eval, nodes);
    if (val > best_val) {
      best_val = val;
      best_idx = i;
    }
    if (val > alpha) alpha = val;
  }
  return std::get<2>(seqs[best_idx]);
}

static std::string json_escape(const std::string& s) {
  std::ostringstream o;
  for (char c : s) {
    if (c == '"') o << "\\\"";
    else if (c == '\\') o << "\\\\";
    else o << c;
  }
  return o.str();
}

}  // namespace

int main(int argc, char** argv) {
  std::string pos_id = "pos01_std_open";
  std::string policy = "baseline_depth1";
  int policy_depth = 1;
  int opp_depth = 3;
  bool policy_pos_eval = false;
  bool opp_pos_eval = false;

  for (int i = 1; i < argc; ++i) {
    std::string a = argv[i];
    if (a == "--pos" && i + 1 < argc) pos_id = argv[++i];
    else if (a == "--policy" && i + 1 < argc) policy = argv[++i];
    else if (a == "--policy-depth" && i + 1 < argc) policy_depth = std::stoi(argv[++i]);
    else if (a == "--opp-depth" && i + 1 < argc) opp_depth = std::stoi(argv[++i]);
    else if (a == "--policy-eval" && i + 1 < argc) policy_pos_eval = (std::string(argv[++i]) == "pos");
    else if (a == "--opp-eval" && i + 1 < argc) opp_pos_eval = (std::string(argv[++i]) == "pos");
  }

  auto all_pos = get_positions();
  const PositionSpec* spec = nullptr;
  for (const auto& p : all_pos) {
    if (pos_id == p.id) { spec = &p; break; }
  }
  if (!spec) {
    std::cerr << "Unknown position: " << pos_id << "\n";
    return 2;
  }

  Slice bk = spec->bk;
  Slice wt = spec->wt;
  if (!board_valid(bk, wt)) {
    std::cerr << "Invalid board for " << pos_id << "\n";
    return 3;
  }

  bool blacks_turn = spec->blacks_turn;
  uint64_t policy_nodes = 0;
  uint64_t opp_nodes = 0;
  int policy_turns = 0;
  int total_plies = 0;

  std::vector<std::string> actions;
  GameHistory history;
  std::string winner = "draw";
  std::string term_reason = "max_plies";

  auto t0 = std::chrono::steady_clock::now();

  for (int ply = 1; ply <= MAX_PLIES; ++ply) {
    bool is_tas = (blacks_turn == spec->tas_is_black);
    int d = is_tas ? policy_depth : opp_depth;
    bool use_pos = is_tas ? policy_pos_eval : opp_pos_eval;
    uint64_t& node_cnt = is_tas ? policy_nodes : opp_nodes;

    auto seq = pick_best_sequence(bk, wt, blacks_turn, d, use_pos, node_cnt);
    if (seq.empty()) {
      winner = blacks_turn ? "white" : "black";
      term_reason = "no_legal_moves";
      break;
    }

    total_plies = ply;
    if (is_tas) ++policy_turns;

    bool draw_by_hist = false;
    std::ostringstream mv_str;
    for (size_t k = 0; k < seq.size(); ++k) {
      if (k > 0) mv_str << "x";
      mv_str << to_string(seq[k]);
      bool cap = do_move(bk, wt, seq[k]);
      if (history.update(bk, wt, seq[k], cap)) {
        draw_by_hist = true;
        break;
      }
    }
    actions.push_back((blacks_turn ? "B:" : "W:") + mv_str.str());

    if (draw_by_hist) {
      winner = "draw";
      term_reason = "history_draw";
      break;
    }

    if (bk == 0) {
      winner = "white";
      term_reason = "all_captured";
      break;
    }
    if (wt == 0) {
      winner = "black";
      term_reason = "all_captured";
      break;
    }

    blacks_turn = !blacks_turn;
  }

  auto t1 = std::chrono::steady_clock::now();
  int64_t elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

  std::string tas_side = spec->tas_is_black ? "black" : "white";
  bool solved = (winner == tas_side);
  int bm_final = __builtin_popcount(get_men_32(bk));
  int bK_final = __builtin_popcount(get_kings_32(bk));
  int wm_final = __builtin_popcount(get_men_32(wt));
  int wK_final = __builtin_popcount(get_kings_32(wt));
  int raw_margin = material_margin_for_black(bk, wt);
  int tas_margin = spec->tas_is_black ? raw_margin : -raw_margin;

  std::cout << "{\n";
  std::cout << "  \"pos_id\": \"" << json_escape(pos_id) << "\",\n";
  std::cout << "  \"seed\": " << spec->seed << ",\n";
  std::cout << "  \"policy\": \"" << json_escape(policy) << "\",\n";
  std::cout << "  \"policy_depth\": " << policy_depth << ",\n";
  std::cout << "  \"policy_eval\": \"" << (policy_pos_eval ? "pos" : "material") << "\",\n";
  std::cout << "  \"opp_depth\": " << opp_depth << ",\n";
  std::cout << "  \"opp_eval\": \"" << (opp_pos_eval ? "pos" : "material") << "\",\n";
  std::cout << "  \"tas_side\": \"" << tas_side << "\",\n";
  std::cout << "  \"init_bk\": \"" << spec->bk << "\",\n";
  std::cout << "  \"init_wt\": \"" << spec->wt << "\",\n";
  std::cout << "  \"init_blacks_turn\": " << (spec->blacks_turn ? "true" : "false") << ",\n";
  std::cout << "  \"final_bk\": \"" << bk << "\",\n";
  std::cout << "  \"final_wt\": \"" << wt << "\",\n";
  std::cout << "  \"final_black_men\": " << bm_final << ",\n";
  std::cout << "  \"final_black_kings\": " << bK_final << ",\n";
  std::cout << "  \"final_white_men\": " << wm_final << ",\n";
  std::cout << "  \"final_white_kings\": " << wK_final << ",\n";
  std::cout << "  \"winner\": \"" << winner << "\",\n";
  std::cout << "  \"term_reason\": \"" << term_reason << "\",\n";
  std::cout << "  \"solved\": " << (solved ? "true" : "false") << ",\n";
  std::cout << "  \"material_margin\": " << tas_margin << ",\n";
  std::cout << "  \"policy_turns\": " << policy_turns << ",\n";
  std::cout << "  \"total_plies\": " << total_plies << ",\n";
  std::cout << "  \"policy_nodes\": " << policy_nodes << ",\n";
  std::cout << "  \"opp_nodes\": " << opp_nodes << ",\n";
  std::cout << "  \"elapsed_us\": " << elapsed_us << ",\n";
  std::cout << "  \"actions\": [";
  for (size_t i = 0; i < actions.size(); ++i) {
    if (i > 0) std::cout << ", ";
    std::cout << "\"" << json_escape(actions[i]) << "\"";
  }
  std::cout << "]\n";
  std::cout << "}\n";
  return 0;
}
