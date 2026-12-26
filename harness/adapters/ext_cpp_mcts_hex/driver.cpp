// Deterministic headless driver for patrikasvanagas/MCTS-Hex-CPP14
// Links unmodified upstream board.cpp and cell_state.cpp.
// Blue = Agent (top-to-bottom), Red = Fixed deterministic opponent (left-to-right).

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <deque>
#include <iomanip>
#include <iostream>
#include <limits>
#include <random>
#include <sstream>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#include "board.h"
#include "cell_state.h"

namespace {

static const int kDr[6] = {-1, -1, 0, 1, 1, 0};
static const int kDc[6] = {0, 1, 1, 0, -1, -1};

enum Cell : uint8_t { EMPTY = 0, BLUE = 1, RED = 2 };

struct DSU {
  std::vector<int> parent;
  std::vector<uint8_t> rank;
  explicit DSU(int n) : parent(n), rank(n, 0) {
    for (int i = 0; i < n; ++i) parent[i] = i;
  }
  int find(int x) {
    while (parent[x] != x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  void unite(int a, int b) {
    a = find(a);
    b = find(b);
    if (a == b) return;
    if (rank[a] < rank[b]) std::swap(a, b);
    parent[b] = a;
    if (rank[a] == rank[b]) ++rank[a];
  }
};

struct FastHex {
  int n;
  std::vector<uint8_t> grid;

  explicit FastHex(int size) : n(size), grid(size * size, EMPTY) {}

  void set(int r, int c, uint8_t p) { grid[r * n + c] = p; }
  uint8_t get(int r, int c) const { return grid[r * n + c]; }

  bool check_win(uint8_t player) const {
    const int total = n * n;
    const int src = total;
    const int dst = total + 1;
    DSU dsu(total + 2);
    for (int r = 0; r < n; ++r) {
      for (int c = 0; c < n; ++c) {
        int idx = r * n + c;
        if (grid[idx] != player) continue;
        if (player == BLUE) {
          if (r == 0) dsu.unite(idx, src);
          if (r == n - 1) dsu.unite(idx, dst);
        } else {
          if (c == 0) dsu.unite(idx, src);
          if (c == n - 1) dsu.unite(idx, dst);
        }
        for (int k = 0; k < 6; ++k) {
          int nr = r + kDr[k];
          int nc = c + kDc[k];
          if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
            int nidx = nr * n + nc;
            if (grid[nidx] == player) dsu.unite(idx, nidx);
          }
        }
      }
    }
    return dsu.find(src) == dsu.find(dst);
  }

  // 0-1 BFS shortest path distance for player (EMPTY costs 1, player costs 0, opp impassable).
  int shortest_path_dist(uint8_t player) const {
    const int INF = 1000000;
    const int total = n * n;
    std::vector<int> dist(total, INF);
    std::deque<int> dq;
    for (int i = 0; i < n; ++i) {
      int r = (player == BLUE) ? 0 : i;
      int c = (player == BLUE) ? i : 0;
      int idx = r * n + c;
      if (grid[idx] == player) {
        dist[idx] = 0;
        dq.push_front(idx);
      } else if (grid[idx] == EMPTY) {
        dist[idx] = 1;
        dq.push_back(idx);
      }
    }
    int best = INF;
    while (!dq.empty()) {
      int cur = dq.front();
      dq.pop_front();
      int r = cur / n;
      int c = cur % n;
      if ((player == BLUE && r == n - 1) || (player == RED && c == n - 1)) {
        best = std::min(best, dist[cur]);
        continue;
      }
      if (dist[cur] >= best) continue;
      for (int k = 0; k < 6; ++k) {
        int nr = r + kDr[k];
        int nc = c + kDc[k];
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
        int nidx = nr * n + nc;
        if (grid[nidx] != EMPTY && grid[nidx] != player) continue;
        int w = (grid[nidx] == player) ? 0 : 1;
        if (dist[cur] + w < dist[nidx]) {
          dist[nidx] = dist[cur] + w;
          if (w == 0) dq.push_front(nidx);
          else dq.push_back(nidx);
        }
      }
    }
    return best;
  }

  std::vector<int> empty_cells() const {
    std::vector<int> out;
    out.reserve(n * n);
    for (int i = 0; i < n * n; ++i) {
      if (grid[i] == EMPTY) out.push_back(i);
    }
    return out;
  }
};

// Fixed deterministic Red opponent:
// 1) Immediate winning move
// 2) Immediate block of Blue's winning move
// 3) Minimize (red_dist * 100 - blue_dist * 55 + center_penalty)
int choose_red_move(FastHex& hex) {
  auto empties = hex.empty_cells();
  if (empties.empty()) return -1;

  for (int idx : empties) {
    hex.grid[idx] = RED;
    bool w = hex.check_win(RED);
    hex.grid[idx] = EMPTY;
    if (w) return idx;
  }
  for (int idx : empties) {
    hex.grid[idx] = BLUE;
    bool w = hex.check_win(BLUE);
    hex.grid[idx] = EMPTY;
    if (w) return idx;
  }

  int best_idx = empties[0];
  int best_score = std::numeric_limits<int>::max();
  double center = (hex.n - 1) * 0.5;
  for (int idx : empties) {
    int r = idx / hex.n;
    int c = idx % hex.n;
    hex.grid[idx] = RED;
    int rdist = hex.shortest_path_dist(RED);
    int bdist = hex.shortest_path_dist(BLUE);
    hex.grid[idx] = EMPTY;
    double cpen = std::abs(r - center) + std::abs(c - center);
    int score = rdist * 100 - bdist * 55 + static_cast<int>(cpen * 4.0);
    if (score < best_score) {
      best_score = score;
      best_idx = idx;
    }
  }
  return best_idx;
}

struct MctsNode {
  int move;
  uint8_t player_who_moved;
  int visits;
  double wins;
  int parent;
  std::vector<int> children;
  std::vector<int> untried;
};

int choose_blue_mcts(const FastHex& root_hex, int iterations, double c_uct, uint64_t seed) {
  auto root_empties = root_hex.empty_cells();
  if (root_empties.size() == 1) return root_empties[0];

  // Deterministic RNG seeded per position/policy/ply
  std::mt19937_64 rng(seed);

  std::vector<MctsNode> tree;
  tree.reserve(iterations + 8);
  MctsNode root;
  root.move = -1;
  root.player_who_moved = RED;  // Blue moves next
  root.visits = 0;
  root.wins = 0.0;
  root.parent = -1;
  root.untried = root_empties;
  tree.push_back(std::move(root));

  const int n = root_hex.n;
  const int total = n * n;
  std::vector<uint8_t> sim_grid(total);
  std::vector<int> sim_empties;
  sim_empties.reserve(total);

  for (int it = 0; it < iterations; ++it) {
    sim_grid = root_hex.grid;
    int node_idx = 0;
    uint8_t to_move = BLUE;

    // Selection
    while (tree[node_idx].untried.empty() && !tree[node_idx].children.empty()) {
      double log_parent = std::log(static_cast<double>(tree[node_idx].visits));
      int best_child = tree[node_idx].children[0];
      double best_uct = -1e18;
      for (int ch : tree[node_idx].children) {
        const auto& cn = tree[ch];
        double uct = (cn.wins / static_cast<double>(cn.visits)) +
                     c_uct * std::sqrt(log_parent / static_cast<double>(cn.visits));
        if (uct > best_uct) {
          best_uct = uct;
          best_child = ch;
        }
      }
      node_idx = best_child;
      sim_grid[tree[node_idx].move] = tree[node_idx].player_who_moved;
      to_move = (tree[node_idx].player_who_moved == BLUE) ? RED : BLUE;
    }

    // Expansion
    if (!tree[node_idx].untried.empty()) {
      std::uniform_int_distribution<size_t> dist(0, tree[node_idx].untried.size() - 1);
      size_t pick = dist(rng);
      int mv = tree[node_idx].untried[pick];
      tree[node_idx].untried[pick] = tree[node_idx].untried.back();
      tree[node_idx].untried.pop_back();

      sim_grid[mv] = to_move;
      MctsNode child;
      child.move = mv;
      child.player_who_moved = to_move;
      child.visits = 0;
      child.wins = 0.0;
      child.parent = node_idx;
      tree.push_back(std::move(child));
      int child_idx = static_cast<int>(tree.size()) - 1;
      tree[node_idx].children.push_back(child_idx);
      node_idx = child_idx;
      to_move = (to_move == BLUE) ? RED : BLUE;
    }

    // Fast Hex random playout (Hex has no draws: filling all empty cells always determines winner).
    sim_empties.clear();
    for (int i = 0; i < total; ++i) {
      if (sim_grid[i] == EMPTY) sim_empties.push_back(i);
    }
    for (size_t i = sim_empties.size(); i > 1; --i) {
      std::uniform_int_distribution<size_t> dist(0, i - 1);
      std::swap(sim_empties[i - 1], sim_empties[dist(rng)]);
    }
    uint8_t p = to_move;
    for (int idx : sim_empties) {
      sim_grid[idx] = p;
      p = (p == BLUE) ? RED : BLUE;
    }

    // Check winner via DSU on completed board (top-to-bottom Blue).
    DSU dsu(total + 2);
    const int src = total;
    const int dst = total + 1;
    for (int r = 0; r < n; ++r) {
      for (int c = 0; c < n; ++c) {
        int idx = r * n + c;
        if (sim_grid[idx] != BLUE) continue;
        if (r == 0) dsu.unite(idx, src);
        if (r == n - 1) dsu.unite(idx, dst);
        for (int k = 0; k < 6; ++k) {
          int nr = r + kDr[k];
          int nc = c + kDc[k];
          if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
            int nidx = nr * n + nc;
            if (sim_grid[nidx] == BLUE) dsu.unite(idx, nidx);
          }
        }
      }
    }
    uint8_t winner = (dsu.find(src) == dsu.find(dst)) ? BLUE : RED;

    // Backpropagation
    int cur = node_idx;
    while (cur != -1) {
      tree[cur].visits += 1;
      if (tree[cur].player_who_moved == winner) tree[cur].wins += 1.0;
      cur = tree[cur].parent;
    }
  }

  // Pick child with highest visit count (standard robust MCTS selection)
  int best_move = root_empties[0];
  int best_visits = -1;
  double best_wr = -1.0;
  for (int ch : tree[0].children) {
    const auto& cn = tree[ch];
    double wr = cn.visits > 0 ? cn.wins / cn.visits : 0.0;
    if (cn.visits > best_visits || (cn.visits == best_visits && wr > best_wr)) {
      best_visits = cn.visits;
      best_wr = wr;
      best_move = cn.move;
    }
  }
  return best_move;
}

struct PresetMove {
  int r;
  int c;
  uint8_t p;
};

struct Scenario {
  std::string id;
  int size;
  uint64_t seed;
  std::vector<PresetMove> presets;
};

std::vector<Scenario> get_scenarios() {
  return {
      {"pos01_5x5_empty", 5, 101, {}},
      {"pos02_5x5_corner_race", 5, 202, {{1, 1, BLUE}, {2, 2, RED}}},
      {"pos03_6x6_empty", 6, 303, {}},
      {"pos04_6x6_red_center", 6, 404, {{2, 2, RED}, {3, 3, RED}, {1, 3, BLUE}}},
      {"pos05_7x7_empty", 7, 505, {}},
      {"pos06_7x7_mid_bridge", 7, 606, {{1, 3, BLUE}, {3, 2, BLUE}, {2, 1, RED}, {2, 4, RED}}},
      {"pos07_7x7_red_pressure",
       7,
       707,
       {{3, 0, RED}, {3, 2, RED}, {3, 4, RED}, {2, 3, BLUE}, {4, 3, BLUE}}},
      {"pos08_8x8_opening", 8, 808, {{3, 3, BLUE}, {4, 2, RED}}},
  };
}

std::string move_label(int r, int c) {
  std::string s;
  s.push_back(static_cast<char>('a' + c));
  s += std::to_string(r + 1);
  return s;
}

}  // namespace

int main(int argc, char** argv) {
  if (argc != 3) {
    std::cerr << "Usage: " << argv[0] << " <scenario_id> <policy>\n";
    return 1;
  }
  std::string scenario_id = argv[1];
  std::string policy = argv[2];

  auto scenarios = get_scenarios();
  const Scenario* sc = nullptr;
  for (const auto& s : scenarios) {
    if (s.id == scenario_id) {
      sc = &s;
      break;
    }
  }
  if (!sc) {
    std::cerr << "Unknown scenario_id: " << scenario_id << "\n";
    return 1;
  }

  int iterations = 0;
  double c_uct = 1.41421356;
  uint64_t policy_salt = 0;
  if (policy == "baseline_mcts_low") {
    iterations = 20;
    c_uct = 1.41421356;
    policy_salt = 11111ULL;
  } else if (policy == "tas_mcts_high") {
    iterations = 2500;
    c_uct = 0.9;
    policy_salt = 99999ULL;
  } else {
    std::cerr << "Unknown policy: " << policy << "\n";
    return 1;
  }

  auto t0 = std::chrono::steady_clock::now();

  // Authoritative upstream Board instance
  Board board(sc->size);
  FastHex hex(sc->size);

  for (const auto& pm : sc->presets) {
    Cell_state cs = (pm.p == BLUE) ? Cell_state::Blue : Cell_state::Red;
    board.make_move(pm.r, pm.c, cs);
    hex.set(pm.r, pm.c, pm.p);
  }

  struct ActionRecord {
    int ply;
    std::string player;
    int row;
    int col;
    std::string move;
  };
  std::vector<ActionRecord> actions;

  int blue_moves = 0;
  int red_moves = 0;
  int ply = 0;
  Cell_state winner = board.check_winner();
  uint8_t current = BLUE;

  while (winner == Cell_state::Empty) {
    int mv = -1;
    if (current == BLUE) {
      uint64_t step_seed = sc->seed * 1000003ULL ^ policy_salt ^ (static_cast<uint64_t>(ply + 1) * 2654435761ULL);
      mv = choose_blue_mcts(hex, iterations, c_uct, step_seed);
      if (mv < 0) break;
      int r = mv / sc->size;
      int c = mv % sc->size;
      board.make_move(r, c, Cell_state::Blue);
      hex.set(r, c, BLUE);
      ++blue_moves;
      ++ply;
      actions.push_back({ply, "B", r, c, move_label(r, c)});
      current = RED;
    } else {
      mv = choose_red_move(hex);
      if (mv < 0) break;
      int r = mv / sc->size;
      int c = mv % sc->size;
      board.make_move(r, c, Cell_state::Red);
      hex.set(r, c, RED);
      ++red_moves;
      ++ply;
      actions.push_back({ply, "R", r, c, move_label(r, c)});
      current = BLUE;
    }
    winner = board.check_winner();
  }

  auto t1 = std::chrono::steady_clock::now();
  long long elapsed_us =
      std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

  bool solved = (winner == Cell_state::Blue);
  std::string winner_str = (winner == Cell_state::Blue) ? "B" : (winner == Cell_state::Red ? "R" : "NONE");
  int final_score = solved ? (1000 - blue_moves) : (-blue_moves);

  std::cout << "{\n";
  std::cout << "  \"scenario_id\": \"" << sc->id << "\",\n";
  std::cout << "  \"board_size\": " << sc->size << ",\n";
  std::cout << "  \"seed\": " << sc->seed << ",\n";
  std::cout << "  \"policy\": \"" << policy << "\",\n";
  std::cout << "  \"iterations_per_move\": " << iterations << ",\n";
  std::cout << "  \"c_uct\": " << std::fixed << std::setprecision(4) << c_uct << ",\n";
  std::cout << "  \"winner\": \"" << winner_str << "\",\n";
  std::cout << "  \"solved\": " << (solved ? "true" : "false") << ",\n";
  std::cout << "  \"blue_moves\": " << blue_moves << ",\n";
  std::cout << "  \"red_moves\": " << red_moves << ",\n";
  std::cout << "  \"total_plies\": " << ply << ",\n";
  std::cout << "  \"final_score\": " << final_score << ",\n";
  std::cout << "  \"elapsed_us\": " << elapsed_us << ",\n";
  std::cout << "  \"presets\": [";
  for (size_t i = 0; i < sc->presets.size(); ++i) {
    if (i) std::cout << ", ";
    std::cout << "{\"row\": " << sc->presets[i].r << ", \"col\": " << sc->presets[i].c
              << ", \"player\": \"" << (sc->presets[i].p == BLUE ? "B" : "R") << "\"}";
  }
  std::cout << "],\n";
  std::cout << "  \"final_board\": [";
  for (int r = 0; r < sc->size; ++r) {
    if (r) std::cout << ", ";
    std::cout << "\"";
    for (int c = 0; c < sc->size; ++c) {
      uint8_t v = hex.get(r, c);
      std::cout << (v == BLUE ? 'B' : (v == RED ? 'R' : '.'));
    }
    std::cout << "\"";
  }
  std::cout << "],\n";
  std::cout << "  \"actions\": [";
  for (size_t i = 0; i < actions.size(); ++i) {
    if (i) std::cout << ", ";
    std::cout << "{\"ply\": " << actions[i].ply
              << ", \"player\": \"" << actions[i].player
              << "\", \"row\": " << actions[i].row
              << ", \"col\": " << actions[i].col
              << ", \"move\": \"" << actions[i].move << "\"}";
  }
  std::cout << "]\n";
  std::cout << "}\n";
  return 0;
}
