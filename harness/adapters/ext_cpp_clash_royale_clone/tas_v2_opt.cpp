// Multi-threaded deep simulated annealing + local timing-polish TAS optimizer (v2)
// for kusum-bhattarai/Clash-Royale-Clone (MIT, 11f872cd).
// Zero rule changes: drives the unmodified upstream cr::Simulation library directly.

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>
#include <string_view>
#include <thread>
#include <vector>

#include "clash_royale/ai/strategic_controller.hpp"
#include "clash_royale/sim/default_cards.hpp"
#include "clash_royale/sim/entity.hpp"
#include "clash_royale/sim/simulation.hpp"

namespace {

constexpr int kTickRateHz = 10;
constexpr float kDt = cr::kDefaultTimeStep;
constexpr int kDefaultMaxTicks = 1201;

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
static inline std::uint64_t fnv1a_i32(std::uint64_t h, std::int32_t v) { return fnv1a_mix(h, &v, sizeof(v)); }
static inline std::uint64_t fnv1a_str(std::uint64_t h, const std::string& s) { return fnv1a_mix(h, s.data(), s.size()); }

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

static void sort_plan(std::vector<Action>& p) {
    std::stable_sort(p.begin(), p.end(), [](const Action& a, const Action& b) { return a.tick < b.tick; });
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
        const std::size_t b1 = sim.board().getEntities().size();
        p1.update(sim, true, kDt);
        const std::size_t a1 = sim.board().getEntities().size();
        for (std::size_t i = b1; i < a1; ++i) {
            const auto& e = sim.board().getEntities()[i];
            if (e->getIsPlayer()) {
                out.actions.push_back(Action{tick, e->cardId(), e->getLane()});
                ++out.p1_deploys;
            }
        }
        const std::size_t b2 = sim.board().getEntities().size();
        p2.update(sim, false, kDt);
        out.p2_deploys += (sim.board().getEntities().size() - b2);
        sim.step(kDt);
        ++tick;
    }
    fill_outcome(out, sim, seed, tick);
    return out;
}

static MatchOutcome run_replay(std::uint64_t seed, int max_ticks, const std::vector<Action>& plan,
                               bool track_actions = true) {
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
                    if (track_actions) out.actions.push_back(plan[idx]);
                    ++out.p1_deploys;
                }
            }
            ++idx;
        }
        const std::size_t b2 = sim.board().getEntities().size();
        p2.update(sim, false, kDt);
        out.p2_deploys += (sim.board().getEntities().size() - b2);
        sim.step(kDt);
        ++tick;
    }
    fill_outcome(out, sim, seed, tick);
    return out;
}

static bool is_better(const MatchOutcome& a, const MatchOutcome& b) {
    if (a.final_score != b.final_score) return a.final_score > b.final_score;
    const bool a_intact = (a.p1_tower_hp == 7000);
    const bool b_intact = (b.p1_tower_hp == 7000);
    if (a_intact != b_intact) return a_intact;
    const int cd_a = a.p1_crowns - a.p2_crowns;
    const int cd_b = b.p1_crowns - b.p2_crowns;
    if (cd_a != cd_b) return cd_a > cd_b;
    const bool wa = (a.result == "PLAYER_ONE_WINS");
    const bool wb = (b.result == "PLAYER_ONE_WINS");
    if (wa != wb) return wa;
    if (wa && wb && a.ticks_played != b.ticks_played) return a.ticks_played < b.ticks_played;
    if (a.p1_deploys != b.p1_deploys) return a.p1_deploys < b.p1_deploys;
    return false;
}

static double fitness(const MatchOutcome& m) {
    double f = static_cast<double>(m.final_score);
    f += 150.0 * static_cast<double>(m.p1_crowns - m.p2_crowns);
    if (m.p1_tower_hp == 7000) f += 120.0;
    if (m.result == "PLAYER_ONE_WINS") {
        f += 300.0;
        if (m.final_score == 7000 && m.p1_crowns == 3 && m.p1_tower_hp == 7000) {
            // Once perfect 3-0 knockout is reached, push aggressively for speed.
            f += 2000.0 + (1201.0 - static_cast<double>(m.ticks_played)) * 15.0;
        } else {
            f += (1201.0 - static_cast<double>(m.ticks_played)) * 1.5;
        }
    }
    return f;
}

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

static bool write_actions_file(const std::string& path, const std::vector<Action>& actions) {
    std::ofstream ofs(path);
    if (!ofs) return false;
    for (const auto& a : actions) ofs << a.encode() << "\n";
    return true;
}

static std::vector<std::vector<Action>> build_initial_seeds(std::uint64_t seed, int max_ticks,
                                                            const std::string& seed_plan_path) {
    std::vector<std::vector<Action>> seeds;
    if (!seed_plan_path.empty()) {
        std::vector<Action> sp;
        if (read_actions_file(seed_plan_path, sp) && !sp.empty()) {
            seeds.push_back(std::move(sp));
        }
    }
    MatchOutcome base = run_baseline(seed, max_ticks);
    seeds.push_back(base.actions);

    const std::vector<std::vector<std::string_view>> decks = {
        {cr::cards::Pekka, cr::cards::Wizard, cr::cards::Archers, cr::cards::Canon},
        {cr::cards::Pekka, cr::cards::Dragon, cr::cards::Archers, cr::cards::Wizard},
        {cr::cards::Golem, cr::cards::Wizard, cr::cards::Dragon, cr::cards::Archers},
        {cr::cards::Archers, cr::cards::Canon, cr::cards::Pekka, cr::cards::Wizard},
        {cr::cards::Dragon, cr::cards::Archers, cr::cards::Pekka, cr::cards::Goblins},
        {cr::cards::Knight, cr::cards::Archers, cr::cards::Wizard, cr::cards::Pekka},
        {cr::cards::Pekka, cr::cards::Pekka, cr::cards::Wizard, cr::cards::Archers},
        {cr::cards::Archers, cr::cards::Archers, cr::cards::Pekka, cr::cards::Dragon},
        {cr::cards::Golem, cr::cards::Archers, cr::cards::Archers, cr::cards::Wizard},
        {cr::cards::Dragon, cr::cards::Wizard, cr::cards::Knight, cr::cards::Goblins},
    };
    for (int lane_i = 0; lane_i < 2; ++lane_i) {
        cr::Lane l = (lane_i == 0) ? cr::Lane::LEFT : cr::Lane::RIGHT;
        for (const auto& deck : decks) {
            std::vector<Action> cand;
            int t = 0;
            for (int k = 0; k < 28 && t < max_ticks; ++k) {
                cand.push_back(Action{t, std::string(deck[k % deck.size()]), l});
                t += (k == 0) ? 1 : 60;
            }
            seeds.push_back(std::move(cand));
        }
    }
    return seeds;
}

static MatchOutcome polish_plan(std::uint64_t seed, int max_ticks, std::vector<Action> best,
                                int max_rounds) {
    MatchOutcome best_out = run_replay(seed, max_ticks, best, true);
    best = best_out.actions;

    for (int r = 0; r < max_rounds; ++r) {
        bool improved = false;

        // 1. Delete redundant actions
        for (std::size_t i = 0; i < best.size();) {
            std::vector<Action> cand = best;
            cand.erase(cand.begin() + static_cast<std::ptrdiff_t>(i));
            MatchOutcome mo = run_replay(seed, max_ticks, cand, true);
            if (is_better(mo, best_out)) {
                best_out = mo;
                best = mo.actions;
                improved = true;
            } else {
                ++i;
            }
        }

        // 2. Local timing sweep per action (fine + medium pull-forward/push-back)
        for (std::size_t i = 0; i < best.size(); ++i) {
            const int orig_t = best[i].tick;
            for (int d = -20; d <= 15; ++d) {
                if (d == 0) continue;
                int nt = orig_t + d;
                if (nt < 0 || nt >= std::min(max_ticks, best_out.ticks_played)) continue;
                std::vector<Action> cand = best;
                cand[i].tick = nt;
                sort_plan(cand);
                MatchOutcome mo = run_replay(seed, max_ticks, cand, true);
                if (is_better(mo, best_out)) {
                    best_out = mo;
                    best = mo.actions;
                    improved = true;
                    break;
                }
            }
        }

        // 3. Card swap & lane flip per action
        for (std::size_t i = 0; i < best.size(); ++i) {
            const std::string orig_card = best[i].card;
            const cr::Lane orig_lane = best[i].lane;
            for (auto c : kDeployableCards) {
                for (int li = 0; li < 2; ++li) {
                    cr::Lane l = (li == 0) ? cr::Lane::LEFT : cr::Lane::RIGHT;
                    if (c == orig_card && l == orig_lane) continue;
                    std::vector<Action> cand = best;
                    cand[i].card = std::string(c);
                    cand[i].lane = l;
                    MatchOutcome mo = run_replay(seed, max_ticks, cand, true);
                    if (is_better(mo, best_out)) {
                        best_out = mo;
                        best = mo.actions;
                        improved = true;
                    }
                }
            }
        }

        // 4. Insert an extra deploy every 15 ticks across active window
        const int limit = std::min(max_ticks - 1, best_out.ticks_played);
        for (int t = 0; t <= limit; t += 15) {
            for (auto c : kDeployableCards) {
                for (int li = 0; li < 2; ++li) {
                    std::vector<Action> cand = best;
                    cand.push_back(Action{t, std::string(c), li == 0 ? cr::Lane::LEFT : cr::Lane::RIGHT});
                    sort_plan(cand);
                    MatchOutcome mo = run_replay(seed, max_ticks, cand, true);
                    if (is_better(mo, best_out)) {
                        best_out = mo;
                        best = mo.actions;
                        improved = true;
                    }
                }
            }
        }

        if (!improved) break;
    }

    return run_replay(seed, max_ticks, best, true);
}

static void print_json(const MatchOutcome& m, int max_ticks, int threads, int iters_per_thread) {
    std::cout << std::fixed << std::setprecision(1);
    std::cout << "{"
              << "\"mode\":\"search_v2\","
              << "\"seed\":" << m.seed << ","
              << "\"max_ticks\":" << max_ticks << ","
              << "\"tick_rate_hz\":" << kTickRateHz << ","
              << "\"threads\":" << threads << ","
              << "\"iters_per_thread\":" << iters_per_thread << ","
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
    std::uint64_t seed = 42;
    int max_ticks = kDefaultMaxTicks;
    int threads = 16;
    int iters_per_thread = 15000;
    int polish_rounds = 4;
    std::string seed_plan_path;
    std::string dump_path;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--seed" && i + 1 < argc) seed = std::stoull(argv[++i]);
        else if (arg == "--max-ticks" && i + 1 < argc) max_ticks = std::stoi(argv[++i]);
        else if (arg == "--threads" && i + 1 < argc) threads = std::stoi(argv[++i]);
        else if (arg == "--iters" && i + 1 < argc) iters_per_thread = std::stoi(argv[++i]);
        else if (arg == "--polish-rounds" && i + 1 < argc) polish_rounds = std::stoi(argv[++i]);
        else if (arg == "--seed-plan" && i + 1 < argc) seed_plan_path = argv[++i];
        else if (arg == "--dump-actions" && i + 1 < argc) dump_path = argv[++i];
    }

    const auto init_seeds = build_initial_seeds(seed, max_ticks, seed_plan_path);

    std::mutex mtx;
    MatchOutcome global_best_out = run_baseline(seed, max_ticks);
    std::vector<Action> global_best_plan = global_best_out.actions;

    // Evaluate all initial seeds first
    for (const auto& s : init_seeds) {
        MatchOutcome mo = run_replay(seed, max_ticks, s, true);
        if (is_better(mo, global_best_out)) {
            global_best_out = mo;
            global_best_plan = mo.actions;
        }
    }

    std::vector<std::thread> workers;
    workers.reserve(threads);
    for (int tid = 0; tid < threads; ++tid) {
        workers.emplace_back([&, tid]() {
            OptRng rng(seed * 6364136223846793005ULL + static_cast<std::uint64_t>(tid + 1) * 1442695040888963407ULL);
            std::vector<Action> cur;
            // First 25% of threads start from the best known seed (e.g. v1), rest diversify across archetypes
            if (tid % 4 == 0) {
                cur = global_best_plan;
            } else {
                cur = init_seeds[tid % init_seeds.size()];
            }
            MatchOutcome cur_out = run_replay(seed, max_ticks, cur, true);
            cur = cur_out.actions;
            double cur_fit = fitness(cur_out);

            MatchOutcome local_best_out = cur_out;
            std::vector<Action> local_best = cur;

            for (int it = 0; it < iters_per_thread; ++it) {
                // Periodic reheat to local best halfway through
                if (it == iters_per_thread / 2 && rng.range(0, 1) == 0) {
                    cur = local_best;
                    cur_out = local_best_out;
                    cur_fit = fitness(cur_out);
                }

                std::vector<Action> cand = cur;
                const int op = rng.range(0, 11);
                const int active_lim = std::max(1, std::min(max_ticks - 1, local_best_out.ticks_played));

                if (cand.empty() || op == 0 || op == 1) {
                    // Insert new deploy
                    int t = rng.range(0, active_lim);
                    std::string card(kDeployableCards[rng.range(0, static_cast<int>(kDeployableCards.size()) - 1)]);
                    cr::Lane lane = (rng.range(0, 1) == 0) ? cr::Lane::LEFT : cr::Lane::RIGHT;
                    cand.push_back(Action{t, card, lane});
                } else if (op == 2 || op == 3) {
                    // Fine timing shift (-6..+6)
                    int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                    int delta = (rng.range(0, 1) == 0 ? 1 : -1) * rng.range(1, 6);
                    cand[i].tick = std::clamp(cand[i].tick + delta, 0, max_ticks - 1);
                } else if (op == 4) {
                    // Coarse timing shift (-45..+45)
                    int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                    int delta = (rng.range(0, 1) == 0 ? 1 : -1) * rng.range(7, 45);
                    cand[i].tick = std::clamp(cand[i].tick + delta, 0, max_ticks - 1);
                } else if (op == 5 || op == 6) {
                    // Replace card
                    int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                    cand[i].card = std::string(kDeployableCards[rng.range(0, static_cast<int>(kDeployableCards.size()) - 1)]);
                } else if (op == 7) {
                    // Flip lane
                    int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                    cand[i].lane = (cand[i].lane == cr::Lane::LEFT) ? cr::Lane::RIGHT : cr::Lane::LEFT;
                } else if (op == 8) {
                    // Delete action
                    int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                    cand.erase(cand.begin() + i);
                } else if (op == 9) {
                    // Swap cards between two actions
                    if (cand.size() >= 2) {
                        int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                        int j = rng.range(0, static_cast<int>(cand.size()) - 1);
                        std::swap(cand[i].card, cand[j].card);
                    }
                } else if (op == 10) {
                    // Flip lane slice
                    int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                    int j = std::min(static_cast<int>(cand.size()) - 1, i + rng.range(1, 5));
                    cr::Lane target = (rng.range(0, 1) == 0) ? cr::Lane::LEFT : cr::Lane::RIGHT;
                    for (int k = i; k <= j; ++k) cand[k].lane = target;
                } else {
                    // Pull an action earlier to trigger sooner on elixir curve
                    int i = rng.range(0, static_cast<int>(cand.size()) - 1);
                    int delta = rng.range(1, 20);
                    cand[i].tick = std::max(0, cand[i].tick - delta);
                }

                sort_plan(cand);
                MatchOutcome mo = run_replay(seed, max_ticks, cand, false);
                double cand_fit = fitness(mo);

                double progress = static_cast<double>(it % (iters_per_thread / 2 + 1)) /
                                  static_cast<double>(std::max(1, iters_per_thread / 2));
                double temp = 180.0 * std::pow(0.005, progress);
                bool accept = (cand_fit >= cur_fit);
                if (!accept && temp > 0.05) {
                    if (rng.uniform() < std::exp((cand_fit - cur_fit) / temp)) accept = true;
                }
                if (accept) {
                    cur = std::move(cand);
                    cur_out = mo;
                    cur_fit = cand_fit;
                }
                if (is_better(mo, local_best_out)) {
                    MatchOutcome exact = run_replay(seed, max_ticks, cur, true);
                    // Wait: cand may have been moved; re-run only if accepted else store before move
                    // Use exact replay from cur if accepted, otherwise skip rare edge case
                    if (accept) {
                        local_best_out = exact;
                        local_best = exact.actions;
                    }
                }
            }

            std::lock_guard<std::mutex> lk(mtx);
            if (is_better(local_best_out, global_best_out)) {
                global_best_out = local_best_out;
                global_best_plan = local_best;
            }
        });
    }
    for (auto& th : workers) th.join();

    // Final deterministic local timing polish on global best
    MatchOutcome polished = polish_plan(seed, max_ticks, global_best_plan, polish_rounds);
    if (is_better(polished, global_best_out)) {
        global_best_out = polished;
        global_best_plan = polished.actions;
    }

    if (!dump_path.empty()) {
        if (!write_actions_file(dump_path, global_best_out.actions)) {
            std::cerr << "Failed to write actions file: " << dump_path << "\n";
            return 3;
        }
    }

    print_json(global_best_out, max_ticks, threads, iters_per_thread);
    return 0;
}
