// Deterministic headless driver for CL-BZH/Hex_game_AI (commit bd4513fb9d28).
// Applies a zero-edit PRNG shim over std::random_device and forces single-thread,
// iteration-bounded search (time_ms = 0) so upstream HexMachineMCTS / HexMachineMcIA
// are 100% reproducible across runs.

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <limits>
#include <memory>
#include <queue>
#include <random>
#include <sstream>
#include <string>
#include <vector>

namespace det_shim {
static uint64_t g_seed = 2026ULL;
inline void reseed(uint64_t s) { g_seed = s; }
inline unsigned int next_u32() {
  uint64_t z = (g_seed += 0x9e3779b97f4a7c15ULL);
  z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
  z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
  z = z ^ (z >> 31);
  return static_cast<unsigned int>(z & 0xffffffffULL);
}
struct DetRandomDevice {
  using result_type = unsigned int;
  DetRandomDevice() = default;
  explicit DetRandomDevice(const std::string&) {}
  result_type operator()() { return next_u32(); }
  static constexpr result_type min() { return 0u; }
  static constexpr result_type max() { return 0xffffffffu; }
  double entropy() const noexcept { return 0.0; }
};
}  // namespace det_shim

// Shim std::random_device only for upstream headers (all std headers already included).
#define random_device DetRandomDevice
namespace std {
using det_shim::DetRandomDevice;
}
#include "hex_board.h"
#include "hex_machine_engine.h"
#include "hex_machine_mc.h"
#include "hex_machine_mcts.h"
#undef random_device

static int cell_state(const HexBoard& board, uint size, uint r, uint c) {
  NodeValue v = board.get_node_value((r + 1) * (size + 2) + (c + 1));
  if (v == NodeValue::B) return 0;
  if (v == NodeValue::R) return 1;
  return -1;
}

static std::string board_to_str(const HexBoard& board, uint size) {
  std::string s;
  s.reserve(size * size + size);
  for (uint r = 0; r < size; ++r) {
    for (uint c = 0; c < size; ++c) {
      int st = cell_state(board, size, r, c);
      s.push_back(st == 0 ? 'B' : (st == 1 ? 'R' : '.'));
    }
    if (r + 1 < size) s.push_back('/');
  }
  return s;
}

static std::string get_arg(int argc, char** argv, const std::string& flag, const std::string& def) {
  for (int i = 1; i + 1 < argc; ++i) {
    if (flag == argv[i]) return argv[i + 1];
  }
  return def;
}

int main(int argc, char** argv) {
  uint size = static_cast<uint>(std::stoul(get_arg(argc, argv, "--size", "5")));
  std::string agent_name = get_arg(argc, argv, "--agent", "mcts_tas");
  std::string opp_name = get_arg(argc, argv, "--opp", "mcts_opp");
  uint agent_player = static_cast<uint>(std::stoul(get_arg(argc, argv, "--agent_player", "0")));
  uint agent_factor = static_cast<uint>(std::stoul(get_arg(argc, argv, "--agent_factor", "48")));
  uint opp_factor = static_cast<uint>(std::stoul(get_arg(argc, argv, "--opp_factor", "12")));
  uint64_t seed = std::stoull(get_arg(argc, argv, "--seed", "107"));
  std::string preset = get_arg(argc, argv, "--preset", "");
  uint start_player = static_cast<uint>(std::stoul(get_arg(argc, argv, "--start_player", "0")));

  auto t0 = std::chrono::steady_clock::now();
  HexBoard board(size);
  bool game_end = false;
  uint winner = 99;
  int preset_count = 0;

  if (!preset.empty()) {
    std::stringstream ss(preset);
    std::string tok;
    while (std::getline(ss, tok, ';')) {
      if (tok.empty()) continue;
      uint r = 0, c = 0, p = 0;
      char comma1 = 0, comma2 = 0;
      std::stringstream ts(tok);
      ts >> r >> comma1 >> c >> comma2 >> p;
      bool ok = board.select(r, c, p, game_end, false, nullptr);
      if (!ok) {
        std::cerr << "Illegal preset move " << r << "," << c << "," << p << "\n";
        return 4;
      }
      ++preset_count;
      if (game_end) {
        winner = p;
        break;
      }
    }
  }

  std::vector<int> actions;
  std::vector<uint> move_players;
  std::vector<unsigned long> move_sims;
  std::vector<double> move_wc;

  uint current_player = start_player;
  uint ply = 0;
  while (!game_end && board.get_nb_available_cells() > 0) {
    bool is_agent = (current_player == agent_player);
    const std::string& kind = is_agent ? agent_name : opp_name;
    uint factor = is_agent ? agent_factor : opp_factor;

    // Reseed deterministically per ply & role for clean isolation
    uint64_t ply_seed = seed * 1000003ULL + static_cast<uint64_t>(ply) * 9176ULL +
                        (is_agent ? 101ULL : 202ULL);
    det_shim::reseed(ply_seed);

    uint r = 0, c = 0;
    unsigned long sims = 0;
    double wc = 0.0;

    if (kind == "mcts_low" || kind == "mcts_tas" || kind == "mcts_opp") {
      HexMachineMCTS engine(size, 1, true, nullptr,
                            HexMachineMCTS::SelectionStrategy::VISITS,
                            factor, 0, 1);
      engine.get_position(board, r, c, current_player);
      sims = engine.last_move_info().simulations;
      wc = engine.last_move_info().win_chance;
    } else if (kind == "mc_det") {
      HexMachineMcIA engine(size, 1, true, nullptr, 0);
      engine.get_position(board, r, c, current_player);
      sims = engine.last_move_info().simulations;
      wc = engine.last_move_info().win_chance;
    } else {
      std::cerr << "Unknown engine kind: " << kind << "\n";
      return 2;
    }

    bool ok = board.select(r, c, current_player, game_end, false, nullptr);
    if (!ok) {
      std::cerr << "Illegal move " << r << "," << c << " by " << current_player << "\n";
      return 3;
    }
    actions.push_back(static_cast<int>(r * size + c));
    move_players.push_back(current_player);
    move_sims.push_back(sims);
    move_wc.push_back(wc);

    if (game_end) {
      winner = current_player;
      break;
    }
    current_player = 1 - current_player;
    ++ply;
  }

  auto t1 = std::chrono::steady_clock::now();
  double wall_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
  bool agent_won = (winner == agent_player);

  std::cout << std::fixed << std::setprecision(4);
  std::cout << "{";
  std::cout << "\"board_size\":" << size << ",";
  std::cout << "\"agent\":\"" << agent_name << "\",";
  std::cout << "\"opp\":\"" << opp_name << "\",";
  std::cout << "\"agent_player\":" << agent_player << ",";
  std::cout << "\"start_player\":" << start_player << ",";
  std::cout << "\"agent_factor\":" << agent_factor << ",";
  std::cout << "\"opp_factor\":" << opp_factor << ",";
  std::cout << "\"seed\":" << seed << ",";
  std::cout << "\"preset_count\":" << preset_count << ",";
  std::cout << "\"preset\":\"" << preset << "\",";
  std::cout << "\"winner\":" << winner << ",";
  std::cout << "\"agent_won\":" << (agent_won ? "true" : "false") << ",";
  std::cout << "\"total_plies\":" << actions.size() << ",";
  std::cout << "\"final_board\":\"" << board_to_str(board, size) << "\",";
  std::cout << "\"wall_ms\":" << wall_ms << ",";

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

  std::cout << "\"move_sims\":[";
  for (size_t i = 0; i < move_sims.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << move_sims[i];
  }
  std::cout << "],";

  std::cout << "\"move_win_chances\":[";
  for (size_t i = 0; i < move_wc.size(); ++i) {
    if (i) std::cout << ",";
    std::cout << move_wc[i];
  }
  std::cout << "]";

  std::cout << "}\n";
  return 0;
}
