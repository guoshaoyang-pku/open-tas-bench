// Deterministic C++20 headless harness & TAS optimizer for kusum-bhattarai/Clash-Royale-Clone (MIT, 11f872cd).
// Zero rule changes: drives the unmodified upstream cr::Simulation library directly.

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <string_view>
#include <vector>

#include "clash_royale/ai/strategic_controller.hpp"
#include "clash_royale/sim/default_cards.hpp"
#include "clash_royale/sim/entity.hpp"
#include "clash_royale/sim/simulation.hpp"

namespace {

constexpr int kTickRateHz = 10;
constexpr float kDt = cr::kDefaultTimeStep;  // 0.1f
constexpr int kDefaultMaxTicks = 1201;       // >= 120.0s accounting for IEEE-754 0.1f accumulation

const std::array<std::string_view, 8> kDeployableCards = {
    cr::cards::Knight, cr::cards::Golem,  cr::cards::Pekka,   cr::cards::Goblins,
    cr::cards::Dragon, cr::cards::Wizard, cr::cards::Archers, cr::cards::Canon,
};

struct Action {
    int tick = 0;
    std::string card;
    cr::Lane lane = cr::Lane::LEFT;

    std::string encode() const {
        return std::to_string(tick) + ":" + card + ":" + (lane == cr::Lane::LEFT ? "L" : "R");
    }
};

struct MatchOutcome {
    std::uint64_t seed = 42;
    int ticks_played = 0;
    float elapsed_s = 0.0f;
    std::string result = "DRAW";
    int p1_tower_hp = 0;
    int p2_tower_hp = 0;
    int p1_crowns = 0;
    int p2_crowns = 0;
    int final_score = 0;
    std::size_t p1_deploys = 0;
    std::size_t p2_deploys = 0;
    double p1_elixir = 0.0;
    double p2_elixir = 0.0;
    std::string state_hash_hex;
    std::vector<Action> actions;
};

static inline std::uint64_t fnv1a_mix(std::uint64_t h, const void* data, std::size_t len) {
    const auto* p = static_cast<const unsigned char*>(data);
    for (std::size_t i = 0; i < len; ++i) {
        h ^= static_cast<std::uint64_t>(p[i]);
        h *= 1099511628211ULL;
    }
    return h;
}

static inline std::uint64_t fnv1a_i32(std::uint64_t h, std::int32_t v) {
    return fnv1a_mix(h, &v, sizeof(v));
}

static inline std::uint64_t fnv1a_str(std::uint64_t h, const std::string& s) {
    return fnv1a_mix(h, s.data(), s.size());
}

static std::string to_hex64(std::uint64_t v) {
    std::ostringstream oss;
    oss << std::hex << std::setfill('0') << std::setw(16) << v;
    return oss.str();
}

static std::string result_name(cr::MatchResult r) {
    switch (r) {
        case cr::MatchResult::PLAYER_ONE_WINS: return "PLAYER_ONE_WINS";
        case cr::MatchResult::PLAYER_TWO_WINS: return "PLAYER_TWO_WINS";
        case cr::MatchResult::DRAW: return "DRAW";
        default: return "IN_PROGRESS";
    }
}

static int count_crowns_won(const cr::Simulation& sim, bool forPlayerOne) {
    bool enemyKingAlive = false;
    int enemyQueensAlive = 0;
    for (const auto& e : sim.board().getEntities()) {
        if (e->getIsPlayer() == forPlayerOne) continue;
        if (e->spec().towerRole == cr::TowerRole::King && e->isAlive()) enemyKingAlive = true;
        if (e->spec().towerRole == cr::TowerRole::Queen && e->isAlive()) ++enemyQueensAlive;
    }
    if (!enemyKingAlive) return 3;
    return 2 - enemyQueensAlive;
}

static std::string compute_state_hash(const cr::Simulation& sim, int ticks) {
    std::uint64_t h = 14695981039346656037ULL;
    h = fnv1a_i32(h, ticks);
    h = fnv1a_i32(h, static_cast<std::int32_t>(sim.result()));
    h = fnv1a_i32(h, static_cast<std::int32_t>(std::lround(sim.elixir(true) * 100.0f)));
    h = fnv1a_i32(h, static_cast<std::int32_t>(std::lround(sim.elixir(false) * 100.0f)));
    const auto& ents = sim.board().getEntities();
    h = fnv1a_i32(h, static_cast<std::int32_t>(ents.size()));
    for (const auto& e : ents) {
        if (!e->isAlive()) continue;
        h = fnv1a_str(h, e->cardId());
        h = fnv1a_i32(h, e->getIsPlayer() ? 1 : 0);
        h = fnv1a_i32(h, static_cast<std::int32_t>(e->getLane()));
        h = fnv1a_i32(h, e->getX());
        h = fnv1a_i32(h, e->getY());
        h = fnv1a_i32(h, e->getHealth());
    }
    return to_hex64(h);
}

static void fill_outcome(MatchOutcome& out, const cr::Simulation& sim, std::uint64_t seed, int ticks) {
    out.seed = seed;
    out.ticks_played = ticks;
    out.elapsed_s = sim.elapsed();
    out.result = result_name(sim.result());
    out.p1_tower_hp = sim.towerHealth(true);
    out.p2_tower_hp = sim.towerHealth(false);
    out.p1_crowns = count_crowns_won(sim, true);
    out.p2_crowns = count_crowns_won(sim, false);
    out.final_score = out.p1_tower_hp - out.p2_tower_hp;
    out.p1_elixir = static_cast<double>(sim.elixir(true));
    out.p2_elixir = static_cast<double>(sim.elixir(false));
    out.state_hash_hex = compute_state_hash(sim, ticks);
}

static MatchOutcome run_baseline(std::uint64_t seed, int max_ticks) {
    cr::MatchConfig cfg;
    cfg.deterministic = true;
    cfg.seed = seed;
    cfg.matchDuration = 120.0f;

    cr::Simulation sim{cfg};
    cr::StrategicAiController p1;
    cr::StrategicAiController p2;

    MatchOutcome out;
    int tick = 0;
    while (sim.isRunning() && tick < max_ticks) {
        const std::size_t before1 = sim.board().getEntities().size();
        p1.update(sim, true, kDt);
        const std::size_t after1 = sim.board().getEntities().size();
        for (std::size_t i = before1; i < after1; ++i) {
            const auto& e = sim.board().getEntities()[i];
            if (e->getIsPlayer()) {
                out.actions.push_back(Action{tick, e->cardId(), e->getLane()});
                ++out.p1_deploys;
            }
        }
        const std::size_t before2 = sim.board().getEntities().size();
        p2.update(sim, false, kDt);
        const std::size_t after2 = sim.board().getEntities().size();
        out.p2_deploys += (after2 - before2);

        sim.step(kDt);
        ++tick;
    }
    fill_outcome(out, sim, seed, tick);
    return out;
}

static MatchOutcome run_replay(std::uint64_t seed, int max_ticks, const std::vector<Action>& plan,
                               bool record_executed_only = false) {
    cr::MatchConfig cfg;
    cfg.deterministic = true;
    cfg.seed = seed;
    cfg.matchDuration = 120.0f;

    cr::Simulation sim{cfg};
    cr::StrategicAiController p2;

    MatchOutcome out;
    std::size_t idx = 0;
    int tick = 0;
    while (sim.isRunning() && tick < max_ticks) {
        while (idx < plan.size() && plan[idx].tick <= tick) {
            if (plan[idx].tick == tick) {
                if (sim.deploy(plan[idx].card, plan[idx].lane, true)) {
                    out.actions.push_back(plan[idx]);
                    ++out.p1_deploys;
                }
            }
            ++idx;
        }
        const std::size_t before2 = sim.board().getEntities().size();
        p2.update(sim, false, kDt);
        const std::size_t after2 = sim.board().getEntities().size();
        out.p2_deploys += (after2 - before2);

        sim.step(kDt);
        ++tick;
    }
    if (!record_executed_only) {
        // Keep executed actions strictly so replay matches 1:1.
    }
    fill_outcome(out, sim, seed, tick);
    return out;
}

static bool is_better(const MatchOutcome& a, const MatchOutcome& b) {
    // Primary: higher final_score (p1_tower_hp - p2_tower_hp)
    if (a.final_score != b.final_score) return a.final_score > b.final_score;
    // Secondary: higher crown differential
    const int cd_a = a.p1_crowns - a.p2_crowns;
    const int cd_b = b.p1_crowns - b.p2_crowns;
    if (cd_a != cd_b) return cd_a > cd_b;
    // Tertiary: faster win if P1 won
    const bool wa = (a.result == "PLAYER_ONE_WINS");
    const bool wb = (b.result == "PLAYER_ONE_WINS");
    if (wa != wb) return wa;
    if (wa && wb && a.ticks_played != b.ticks_played) return a.ticks_played < b.ticks_played;
    return false;
}

// Fast deterministic splitmix64 PRNG for the TAS optimizer itself (never touches sim RNG).
struct OptRng {
    std::uint64_t s;
    explicit OptRng(std::uint64_t seed) : s(seed ? seed : 0x9e3779b97f4a7c15ULL) {}
    std::uint64_t next() {
        std::uint64_t z = (s += 0x9e3779b97f4a7c15ULL);
        z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
        z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
        return z ^ (z >> 31);
    }
    int range(int lo, int hi) { return lo + static_cast<int>(next() % static_cast<std::uint64_t>(hi - lo + 1)); }
    double uniform() { return static_cast<double>(next() >> 11) * (1.0 / 9007199254740992.0); }
};

static double fitness(const MatchOutcome& m) {
    double f = static_cast<double>(m.final_score);
    f += 100.0 * static_cast<double>(m.p1_crowns - m.p2_crowns);
    if (m.result == "PLAYER_ONE_WINS") {
        f += 200.0 + (1200.0 - static_cast<double>(m.ticks_played)) * 0.5;
    }
    return f;
}

static void sort_plan(std::vector<Action>& p) {
    std::stable_sort(p.begin(), p.end(), [](const Action& a, const Action& b) { return a.tick < b.tick; });
}

static MatchOutcome run_search(std::uint64_t seed, int max_ticks, int iters) {
    OptRng rng(seed * 6364136223846793005ULL + 1442695040888963407ULL);

    // Seed search from baseline StrategicAiController actions
    MatchOutcome base = run_baseline(seed, max_ticks);
    std::vector<Action> cur = base.actions;
    MatchOutcome cur_out = base;
    double cur_fit = fitness(cur_out);

    std::vector<Action> best = cur;
    MatchOutcome best_out = cur_out;

    // Also try a few structured opening archetypes (single-lane rush, dragon/wizard/pekka push, etc.)
    const std::vector<std::vector<std::string_view>> archetypes = {
        {cr::cards::Golem, cr::cards::Wizard, cr::cards::Dragon, cr::cards::Archers},
        {cr::cards::Pekka, cr::cards::Wizard, cr::cards::Dragon, cr::cards::Archers},
        {cr::cards::Dragon, cr::cards::Wizard, cr::cards::Knight, cr::cards::Goblins},
        {cr::cards::Knight, cr::cards::Archers, cr::cards::Dragon, cr::cards::Pekka},
        {cr::cards::Canon, cr::cards::Wizard, cr::cards::Golem, cr::cards::Dragon},
    };
    for (int lane_i = 0; lane_i < 2; ++lane_i) {
        cr::Lane l = (lane_i == 0) ? cr::Lane::LEFT : cr::Lane::RIGHT;
        for (const auto& deck : archetypes) {
            std::vector<Action> cand;
            int t = 0;
            for (int k = 0; k < 24 && t < max_ticks; ++k) {
                cand.push_back(Action{t, std::string(deck[k % deck.size()]), l});
                t += (k == 0) ? 1 : 95;
            }
            MatchOutcome mo = run_replay(seed, max_ticks, cand);
            if (is_better(mo, best_out)) {
                best_out = mo;
                best = mo.actions;
            }
            if (fitness(mo) > cur_fit) {
                cur_out = mo;
                cur = mo.actions;
                cur_fit = fitness(mo);
            }
        }
    }

    for (int it = 0; it < iters; ++it) {
        std::vector<Action> cand = cur;
        int op = rng.range(0, 9);
        if (cand.empty() || op == 0 || op == 1) {
            // Insert a new deploy action
            int t = rng.range(0, std::max(1, std::min(max_ticks - 1, best_out.ticks_played)));
            std::string card(kDeployableCards[rng.range(0, static_cast<int>(kDeployableCards.size()) - 1)]);
            cr::Lane lane = (rng.range(0, 1) == 0) ? cr::Lane::LEFT : cr::Lane::RIGHT;
            cand.push_back(Action{t, card, lane});
        } else if (op == 2 || op == 3) {
            // Shift timing of a random action
            int i = rng.range(0, static_cast<int>(cand.size()) - 1);
            int delta = (rng.range(0, 1) == 0 ? 1 : -1) * rng.range(1, 45);
            cand[i].tick = std::clamp(cand[i].tick + delta, 0, max_ticks - 1);
        } else if (op == 4 || op == 5) {
            // Replace card type of a random action
            int i = rng.range(0, static_cast<int>(cand.size()) - 1);
            cand[i].card = std::string(kDeployableCards[rng.range(0, static_cast<int>(kDeployableCards.size()) - 1)]);
        } else if (op == 6) {
            // Flip lane of a random action
            int i = rng.range(0, static_cast<int>(cand.size()) - 1);
            cand[i].lane = (cand[i].lane == cr::Lane::LEFT) ? cr::Lane::RIGHT : cr::Lane::LEFT;
        } else if (op == 7) {
            // Delete a random action
            int i = rng.range(0, static_cast<int>(cand.size()) - 1);
            cand.erase(cand.begin() + i);
        } else if (op == 8) {
            // Swap cards between two actions
            if (cand.size() >= 2) {
                int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                int j = rng.range(0, static_cast<int>(cand.size()) - 1);
                std::swap(cand[i].card, cand[j].card);
            }
        } else {
            // Flip lane of a random slice (focus/switch push)
            int i = rng.range(0, static_cast<int>(cand.size()) - 1);
            int j = std::min(static_cast<int>(cand.size()) - 1, i + rng.range(1, 4));
            cr::Lane target_lane = (rng.range(0, 1) == 0) ? cr::Lane::LEFT : cr::Lane::RIGHT;
            for (int k = i; k <= j; ++k) cand[k].lane = target_lane;
        }

        sort_plan(cand);
        MatchOutcome mo = run_replay(seed, max_ticks, cand);
        double cand_fit = fitness(mo);

        // Simulated annealing acceptance
        double progress = static_cast<double>(it) / static_cast<double>(std::max(1, iters));
        double temp = 120.0 * std::pow(0.01, progress);
        bool accept = (cand_fit >= cur_fit);
        if (!accept && temp > 0.01) {
            double prob = std::exp((cand_fit - cur_fit) / temp);
            if (rng.uniform() < prob) accept = true;
        }
        if (accept) {
            cur = std::move(cand);
            cur_out = mo;
            cur_fit = cand_fit;
        }
        if (is_better(mo, best_out)) {
            best_out = mo;
            best = mo.actions;
        }
    }

    // Final clean replay of best executed actions
    return run_replay(seed, max_ticks, best);
}

static bool write_actions_file(const std::string& path, const std::vector<Action>& actions) {
    std::ofstream ofs(path);
    if (!ofs) return false;
    for (const auto& a : actions) {
        ofs << a.encode() << "\n";
    }
    return true;
}

static bool read_actions_file(const std::string& path, std::vector<Action>& out) {
    std::ifstream ifs(path);
    if (!ifs) return false;
    out.clear();
    std::string line;
    while (std::getline(ifs, line)) {
        if (line.empty()) continue;
        std::size_t p1 = line.find(':');
        if (p1 == std::string::npos) continue;
        std::size_t p2 = line.find(':', p1 + 1);
        if (p2 == std::string::npos) continue;
        Action a;
        a.tick = std::stoi(line.substr(0, p1));
        a.card = line.substr(p1 + 1, p2 - p1 - 1);
        std::string ls = line.substr(p2 + 1);
        a.lane = (!ls.empty() && ls[0] == 'R') ? cr::Lane::RIGHT : cr::Lane::LEFT;
        out.push_back(a);
    }
    sort_plan(out);
    return true;
}

static void print_json(const MatchOutcome& m, const std::string& mode, int max_ticks) {
    std::cout << std::fixed << std::setprecision(1);
    std::cout << "{"
              << "\"mode\":\"" << mode << "\","
              << "\"seed\":" << m.seed << ","
              << "\"max_ticks\":" << max_ticks << ","
              << "\"tick_rate_hz\":" << kTickRateHz << ","
              << "\"ticks_played\":" << m.ticks_played << ","
              << "\"elapsed_s\":" << m.elapsed_s << ","
              << "\"result\":\"" << m.result << "\","
              << "\"p1_tower_hp\":" << m.p1_tower_hp << ","
              << "\"p2_tower_hp\":" << m.p2_tower_hp << ","
              << "\"p1_crowns\":" << m.p1_crowns << ","
              << "\"p2_crowns\":" << m.p2_crowns << ","
              << "\"final_score\":" << m.final_score << ","
              << "\"p1_deploys\":" << m.p1_deploys << ","
              << "\"p2_deploys\":" << m.p2_deploys << ","
              << "\"p1_elixir\":" << m.p1_elixir << ","
              << "\"p2_elixir\":" << m.p2_elixir << ","
              << "\"state_hash_hex\":\"" << m.state_hash_hex << "\""
              << "}\n";
}

}  // namespace

int main(int argc, char** argv) {
    std::string mode = "baseline";
    std::uint64_t seed = 42;
    int max_ticks = kDefaultMaxTicks;
    int iters = 3000;
    std::string dump_path;
    std::string replay_path;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (arg == "--seed" && i + 1 < argc) seed = std::stoull(argv[++i]);
        else if (arg == "--max-ticks" && i + 1 < argc) max_ticks = std::stoi(argv[++i]);
        else if (arg == "--iters" && i + 1 < argc) iters = std::stoi(argv[++i]);
        else if (arg == "--dump-actions" && i + 1 < argc) dump_path = argv[++i];
        else if (arg == "--replay" && i + 1 < argc) replay_path = argv[++i];
    }

    MatchOutcome out;
    if (mode == "baseline") {
        out = run_baseline(seed, max_ticks);
    } else if (mode == "search") {
        out = run_search(seed, max_ticks, iters);
    } else if (mode == "replay") {
        std::vector<Action> plan;
        if (!read_actions_file(replay_path, plan)) {
            std::cerr << "Failed to read replay file: " << replay_path << "\n";
            return 2;
        }
        out = run_replay(seed, max_ticks, plan);
    } else {
        std::cerr << "Unknown mode: " << mode << "\n";
        return 1;
    }

    if (!dump_path.empty()) {
        if (!write_actions_file(dump_path, out.actions)) {
            std::cerr << "Failed to write actions file: " << dump_path << "\n";
            return 3;
        }
    }

    print_json(out, mode, max_ticks);
    return 0;
}
