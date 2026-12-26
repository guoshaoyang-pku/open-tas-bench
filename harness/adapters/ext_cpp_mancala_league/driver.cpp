#include "GameState.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

// Friend helper declared in upstream GameState.h to construct valid initial states
// without modifying upstream GameState.h or GameState.cpp.
class SimulatorLink {
public:
  static GameState makeState(Player turn, const array<unsigned char, 7> &j1,
                             const array<unsigned char, 7> &j2) {
    GameState s;
    s.turno = turn;
    for (int i = 0; i < 7; ++i) {
      s.piezas[J1][i] = j1[i];
      s.piezas[J2][i] = j2[i];
    }
    return s;
  }
};

struct PositionSpec {
  const char *id;
  const char *desc;
  const char *opening_seq; // sequence of pits 1..6 applied from standard start
  array<unsigned char, 7> j1;
  array<unsigned char, 7> j2;
  bool use_explicit;
};

static GameState standardStart() {
  array<unsigned char, 7> j1 = {0, 4, 4, 4, 4, 4, 4};
  array<unsigned char, 7> j2 = {0, 4, 4, 4, 4, 4, 4};
  return SimulatorLink::makeState(J1, j1, j2);
}

static GameState buildPosition(const PositionSpec &spec, int &opening_plies_out) {
  if (spec.use_explicit) {
    opening_plies_out = 0;
    return SimulatorLink::makeState(J1, spec.j1, spec.j2);
  }
  GameState s = standardStart();
  int plies = 0;
  for (const char *p = spec.opening_seq; *p != '\0'; ++p) {
    int mv = *p - '0';
    s = s.simulateMove(static_cast<Move>(mv));
    ++plies;
  }
  opening_plies_out = plies;
  return s;
}

static string formatBoard(const GameState &s) {
  ostringstream oss;
  oss << "T=" << (s.getCurrentPlayer() == J1 ? "J1" : (s.getCurrentPlayer() == J2 ? "J2" : "NONE"));
  oss << "|J1:" << (int)s.getSeedsAt(J1, GRANERO) << "[";
  for (int i = 1; i <= 6; ++i) {
    if (i > 1) oss << ",";
    oss << (int)s.getSeedsAt(J1, static_cast<Position>(i));
  }
  oss << "]|J2:" << (int)s.getSeedsAt(J2, GRANERO) << "[";
  for (int i = 1; i <= 6; ++i) {
    if (i > 1) oss << ",";
    oss << (int)s.getSeedsAt(J2, static_cast<Position>(i));
  }
  oss << "]";
  return oss.str();
}

static vector<int> legalMoves(const GameState &s) {
  vector<int> moves;
  Player p = s.getCurrentPlayer();
  if (p != J1 && p != J2) return moves;
  for (int i = 1; i <= 6; ++i) {
    if (s.getSeedsAt(p, static_cast<Position>(i)) > 0) {
      moves.push_back(i);
    }
  }
  return moves;
}

// Static evaluation from J1's perspective.
static int evaluateJ1(const GameState &s) {
  int j1_store = s.getScore(J1);
  int j2_store = s.getScore(J2);
  int diff = j1_store - j2_store;
  if (s.isFinalState()) {
    if (j1_store > j2_store) return 1000 + diff;
    if (j1_store < j2_store) return -1000 + diff;
    return 0;
  }
  // Small secondary signal: seeds on side (mild tie-break for mobility/endgame).
  int j1_side = 0, j2_side = 0;
  for (int i = 1; i <= 6; ++i) {
    j1_side += s.getSeedsAt(J1, static_cast<Position>(i));
    j2_side += s.getSeedsAt(J2, static_cast<Position>(i));
  }
  return diff * 10 + (j1_side - j2_side);
}

static int alphabeta(const GameState &s, int depth, int alpha, int beta,
                     uint64_t &nodes) {
  ++nodes;
  if (depth <= 0 || s.isFinalState()) {
    return evaluateJ1(s);
  }
  Player p = s.getCurrentPlayer();
  vector<int> moves = legalMoves(s);
  if (moves.empty()) {
    return evaluateJ1(s);
  }

  // Deterministic move ordering: extra-turn moves first, then higher immediate score.
  struct ScoredMove {
    int mv;
    bool extra;
    int gain;
    GameState next;
  };
  vector<ScoredMove> ordered;
  ordered.reserve(moves.size());
  for (int mv : moves) {
    GameState nxt = s.simulateMove(static_cast<Move>(mv));
    bool extra = (!nxt.isFinalState() && nxt.getCurrentPlayer() == p);
    int gain = nxt.getScore(p) - s.getScore(p);
    ordered.push_back({mv, extra, gain, nxt});
  }
  stable_sort(ordered.begin(), ordered.end(),
              [](const ScoredMove &a, const ScoredMove &b) {
                if (a.extra != b.extra) return a.extra > b.extra;
                if (a.gain != b.gain) return a.gain > b.gain;
                return a.mv < b.mv;
              });

  if (p == J1) {
    int best = -1000000;
    for (const auto &sm : ordered) {
      int val = alphabeta(sm.next, depth - 1, alpha, beta, nodes);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    int best = 1000000;
    for (const auto &sm : ordered) {
      int val = alphabeta(sm.next, depth - 1, alpha, beta, nodes);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}

// Greedy 1-ply policy for current player: maximizes immediate store differential,
// tie-broken by lowest pit index 1..6.
static int chooseGreedy(const GameState &s) {
  Player p = s.getCurrentPlayer();
  vector<int> moves = legalMoves(s);
  int best_mv = moves.front();
  int best_score = -1000000;
  for (int mv : moves) {
    GameState nxt = s.simulateMove(static_cast<Move>(mv));
    int opp = (p == J1) ? J2 : J1;
    int sc = nxt.getScore(p) - nxt.getScore(static_cast<Player>(opp));
    if (sc > best_score) {
      best_score = sc;
      best_mv = mv;
    }
  }
  return best_mv;
}

static int chooseAlphaBeta(const GameState &s, int depth, uint64_t &nodes_out) {
  Player p = s.getCurrentPlayer();
  vector<int> moves = legalMoves(s);
  if (moves.size() == 1) return moves.front();

  int best_mv = moves.front();
  int best_val = (p == J1) ? -1000000 : 1000000;
  int alpha = -1000000;
  int beta = 1000000;

  for (int mv : moves) {
    GameState nxt = s.simulateMove(static_cast<Move>(mv));
    int val = alphabeta(nxt, depth - 1, alpha, beta, nodes_out);
    if (p == J1) {
      if (val > best_val) {
        best_val = val;
        best_mv = mv;
      }
      if (best_val > alpha) alpha = best_val;
    } else {
      if (val < best_val) {
        best_val = val;
        best_mv = mv;
      }
      if (best_val < beta) beta = best_val;
    }
  }
  return best_mv;
}

// 8 diverse valid 48-seed starting positions (all J1 to move).
static const PositionSpec POSITIONS[] = {
    {"pos_01_standard_start",
     "Standard Kalah/Mancala opening (4 seeds per pit, 0/0 stores)",
     "", {0, 4, 4, 4, 4, 4, 4}, {0, 4, 4, 4, 4, 4, 4}, true},
    {"pos_02_extra_turn_lead",
     "Early game: J1 holds extra-turn setup with P4=4, P5=5, P2=2",
     "", {2, 0, 2, 3, 4, 5, 4}, {1, 4, 4, 5, 4, 5, 5}, true},
    {"pos_03_capture_trap",
     "Mid-early capture race: empty pits allow tactical opposite steals",
     "", {5, 3, 0, 4, 0, 5, 4}, {4, 4, 6, 0, 5, 3, 5}, true},
    {"pos_04_asymmetric_heavy",
     "Asymmetric board: J1 overloaded far pits, J2 compact near store",
     "", {4, 1, 1, 2, 6, 7, 6}, {6, 5, 4, 4, 1, 1, 0}, true},
    {"pos_05_near_store_jam",
     "Near-store seed cluster favoring chained extra turns",
     "", {7, 1, 2, 3, 4, 1, 3}, {7, 4, 3, 3, 2, 4, 4}, true},
    {"pos_06_midgame_deficit",
     "Midgame comeback: J1 trails 8-12 with rich counterplay pits",
     "", {8, 2, 3, 0, 5, 4, 2}, {12, 3, 2, 4, 0, 2, 1}, true},
    {"pos_07_starvation_race",
     "Low-seed tactical race testing endgame sweep timing",
     "", {14, 1, 0, 2, 1, 3, 2}, {15, 2, 1, 0, 2, 3, 2}, true},
    {"pos_08_endgame_tension",
     "Balanced endgame tension (16-16 stores, 8 seeds per side)",
     "", {16, 2, 1, 2, 0, 1, 2}, {16, 1, 2, 1, 2, 1, 1}, true},
};

static constexpr int NUM_POSITIONS = sizeof(POSITIONS) / sizeof(POSITIONS[0]);

static bool sanityCheckPositions() {
  for (int i = 0; i < NUM_POSITIONS; ++i) {
    int plies = 0;
    GameState s = buildPosition(POSITIONS[i], plies);
    if (!s.isValidState() || s.isFinalState() || s.getCurrentPlayer() != J1) {
      cerr << "INVALID POSITION " << POSITIONS[i].id << "\n";
      return false;
    }
  }
  return true;
}

int main(int argc, char **argv) {
  if (!sanityCheckPositions()) return 2;

  if (argc >= 2 && string(argv[1]) == "--list") {
    for (int i = 0; i < NUM_POSITIONS; ++i) {
      int plies = 0;
      GameState s = buildPosition(POSITIONS[i], plies);
      cout << POSITIONS[i].id << " | " << formatBoard(s) << "\n";
    }
    return 0;
  }

  if (argc < 3) {
    cerr << "Usage: " << argv[0] << " <pos_id> <baseline|tas_solver> [tas_depth=8] [opp_depth=2]\n";
    return 1;
  }

  string pos_id = argv[1];
  string policy = argv[2];
  int tas_depth = (argc >= 4) ? stoi(argv[3]) : 8;
  int opp_depth = (argc >= 5) ? stoi(argv[4]) : 2;

  const PositionSpec *spec = nullptr;
  for (int i = 0; i < NUM_POSITIONS; ++i) {
    if (pos_id == POSITIONS[i].id) {
      spec = &POSITIONS[i];
      break;
    }
  }
  if (!spec) {
    cerr << "Unknown pos_id: " << pos_id << "\n";
    return 1;
  }
  if (policy != "baseline" && policy != "tas_solver") {
    cerr << "Unknown policy: " << policy << "\n";
    return 1;
  }

  int opening_plies = 0;
  GameState state = buildPosition(*spec, opening_plies);
  string start_board = formatBoard(state);

  vector<int> actions;
  vector<int> move_players;
  uint64_t total_nodes = 0;
  const int max_plies = 200;

  auto t0 = chrono::steady_clock::now();
  while (!state.isFinalState() && (int)actions.size() < max_plies) {
    Player p = state.getCurrentPlayer();
    int mv = 0;
    if (p == J1) {
      if (policy == "baseline") {
        mv = chooseGreedy(state);
      } else {
        mv = chooseAlphaBeta(state, tas_depth, total_nodes);
      }
    } else {
      mv = chooseAlphaBeta(state, opp_depth, total_nodes);
    }
    move_players.push_back(p == J1 ? 1 : 2);
    actions.push_back(mv);
    state = state.simulateMove(static_cast<Move>(mv));
  }
  auto t1 = chrono::steady_clock::now();
  double solve_ms = chrono::duration<double, milli>(t1 - t0).count();

  int j1_score = state.getScore(J1);
  int j2_score = state.getScore(J2);
  Player w = state.getWinner();
  string outcome = (w == J1) ? "win" : ((w == J2) ? "loss" : "draw");
  int winner_num = (w == J1) ? 1 : ((w == J2) ? 2 : 0);
  bool solved = (w == J1);
  string final_board = formatBoard(state);

  cout << "{\n";
  cout << "  \"pos_id\": \"" << spec->id << "\",\n";
  cout << "  \"pos_desc\": \"" << spec->desc << "\",\n";
  cout << "  \"policy\": \"" << policy << "\",\n";
  cout << "  \"tas_depth\": " << tas_depth << ",\n";
  cout << "  \"opp_depth\": " << opp_depth << ",\n";
  cout << "  \"start_board\": \"" << start_board << "\",\n";
  cout << "  \"final_board\": \"" << final_board << "\",\n";
  cout << "  \"j1_score\": " << j1_score << ",\n";
  cout << "  \"j2_score\": " << j2_score << ",\n";
  cout << "  \"score_diff\": " << (j1_score - j2_score) << ",\n";
  cout << "  \"winner\": " << winner_num << ",\n";
  cout << "  \"outcome\": \"" << outcome << "\",\n";
  cout << "  \"solved\": " << (solved ? "true" : "false") << ",\n";
  cout << "  \"final_state\": " << (state.isFinalState() ? "true" : "false") << ",\n";
  cout << "  \"moves\": " << actions.size() << ",\n";
  cout << "  \"nodes\": " << total_nodes << ",\n";
  cout << "  \"solve_ms\": " << solve_ms << ",\n";
  cout << "  \"actions\": [";
  for (size_t i = 0; i < actions.size(); ++i) {
    if (i > 0) cout << ", ";
    cout << actions[i];
  }
  cout << "],\n";
  cout << "  \"move_players\": [";
  for (size_t i = 0; i < move_players.size(); ++i) {
    if (i > 0) cout << ", ";
    cout << move_players[i];
  }
  cout << "]\n";
  cout << "}\n";

  return 0;
}
