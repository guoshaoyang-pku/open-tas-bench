#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include "game/SBGame.hpp"
#include "network/TerminalInput.hpp"

namespace {

struct Rng {
    uint64_t state;
    explicit Rng(uint64_t seed) : state(seed) {}
    uint64_t next_u64() {
        uint64_t z = (state += 0x9e3779b97f4a7c15ULL);
        z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
        z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
        return z ^ (z >> 31);
    }
    int next_int(int n) {
        return static_cast<int>(next_u64() % static_cast<uint64_t>(n));
    }
};

struct Ship {
    int r;
    int c;
    bool vertical;
    int len;
};

constexpr int N = 10;
constexpr std::array<int, 10> FLEET = {4, 3, 3, 2, 2, 2, 1, 1, 1, 1};

bool can_place(const std::array<std::array<char, N>, N>& grid, int r, int c, bool vert, int len) {
    for (int k = 0; k < len; ++k) {
        int rr = r + (vert ? k : 0);
        int cc = c + (vert ? 0 : k);
        if (rr < 0 || rr >= N || cc < 0 || cc >= N) return false;
        for (int dr = -1; dr <= 1; ++dr) {
            for (int dc = -1; dc <= 1; ++dc) {
                int nr = rr + dr;
                int nc = cc + dc;
                if (nr >= 0 && nr < N && nc >= 0 && nc < N && grid[nr][nc] == '#') {
                    return false;
                }
            }
        }
    }
    return true;
}

std::vector<Ship> generate_fleet(uint64_t seed) {
    for (uint64_t attempt = 0; attempt < 10000; ++attempt) {
        Rng rng(seed ^ (attempt * 0x9e3779b97f4a7c15ULL));
        std::array<std::array<char, N>, N> grid{};
        for (auto& row : grid) row.fill(' ');
        std::vector<Ship> ships;
        bool ok = true;
        for (int len : FLEET) {
            bool placed = false;
            for (int tries = 0; tries < 500; ++tries) {
                bool vert = (len == 1) ? true : (rng.next_int(2) == 1);
                int rmax = vert ? (N - len + 1) : N;
                int cmax = vert ? N : (N - len + 1);
                int r = rng.next_int(rmax);
                int c = rng.next_int(cmax);
                if (can_place(grid, r, c, vert, len)) {
                    for (int k = 0; k < len; ++k) {
                        int rr = r + (vert ? k : 0);
                        int cc = c + (vert ? 0 : k);
                        grid[rr][cc] = '#';
                    }
                    ships.push_back({r, c, vert, len});
                    placed = true;
                    break;
                }
            }
            if (!placed) {
                ok = false;
                break;
            }
        }
        if (ok) return ships;
    }
    std::fprintf(stderr, "Failed to generate fleet for seed %llu\n",
                 static_cast<unsigned long long>(seed));
    std::exit(2);
}

std::string build_setup_input(const std::vector<Ship>& ships) {
    std::ostringstream oss;
    for (const auto& s : ships) {
        if (s.len != 1) {
            oss << (s.vertical ? 'v' : 'h') << '\n';
        }
        oss << static_cast<char>('A' + s.r) << ' ' << s.c << '\n';
    }
    oss << "y\n";
    return oss.str();
}

// Mirror SBGame::destroy() halo clearing and return sunk ship length
int mark_sunk_and_clear_halo(std::array<std::array<char, N>, N>& op, int r, int c) {
    op[r][c] = '*';
    std::vector<std::pair<int, int>> cells;
    // Collect connected '*' cells orthogonally
    std::vector<std::pair<int, int>> stack = {{r, c}};
    while (!stack.empty()) {
        auto [cr, cc] = stack.back();
        stack.pop_back();
        if (op[cr][cc] != '*') continue;
        op[cr][cc] = 'D';
        cells.push_back({cr, cc});
        const int drs[4] = {-1, 1, 0, 0};
        const int dcs[4] = {0, 0, -1, 1};
        for (int d = 0; d < 4; ++d) {
            int nr = cr + drs[d];
            int nc = cc + dcs[d];
            if (nr >= 0 && nr < N && nc >= 0 && nc < N && op[nr][nc] == '*') {
                stack.push_back({nr, nc});
            }
        }
    }
    for (auto [cr, cc] : cells) {
        for (int dr = -1; dr <= 1; ++dr) {
            for (int dc = -1; dc <= 1; ++dc) {
                int nr = cr + dr;
                int nc = cc + dc;
                if (nr >= 0 && nr < N && nc >= 0 && nc < N && op[nr][nc] == ' ') {
                    op[nr][nc] = 'X';
                }
            }
        }
    }
    return static_cast<int>(cells.size());
}

std::pair<int, int> pick_baseline_parity_hunt(const std::array<std::array<char, N>, N>& op) {
    // Target mode: orthogonal neighbor of any active hit '*'
    // If two hits are aligned, prefer extending along that line.
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            if (op[r][c] == '*') {
                bool h_adj = (c > 0 && op[r][c - 1] == '*') || (c + 1 < N && op[r][c + 1] == '*');
                bool v_adj = (r > 0 && op[r - 1][c] == '*') || (r + 1 < N && op[r + 1][c] == '*');
                if (h_adj) {
                    if (c > 0 && op[r][c - 1] == ' ') return {r, c - 1};
                    if (c + 1 < N && op[r][c + 1] == ' ') return {r, c + 1};
                }
                if (v_adj) {
                    if (r > 0 && op[r - 1][c] == ' ') return {r - 1, c};
                    if (r + 1 < N && op[r + 1][c] == ' ') return {r + 1, c};
                }
            }
        }
    }
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            if (op[r][c] == '*') {
                const int drs[4] = {-1, 1, 0, 0};
                const int dcs[4] = {0, 0, -1, 1};
                for (int d = 0; d < 4; ++d) {
                    int nr = r + drs[d];
                    int nc = c + dcs[d];
                    if (nr >= 0 && nr < N && nc >= 0 && nc < N && op[nr][nc] == ' ') {
                        return {nr, nc};
                    }
                }
            }
        }
    }
    // Hunt mode: checkerboard parity sweep (r+c)%2==0 first, then (r+c)%2==1
    for (int parity = 0; parity < 2; ++parity) {
        for (int r = 0; r < N; ++r) {
            for (int c = 0; c < N; ++c) {
                if ((r + c) % 2 == parity && op[r][c] == ' ') {
                    return {r, c};
                }
            }
        }
    }
    return {-1, -1};
}

std::pair<int, int> pick_tas_prob_density(const std::array<std::array<char, N>, N>& op,
                                          const std::array<int, 5>& rem) {
    bool has_active_hit = false;
    int active_hits = 0;
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            if (op[r][c] == '*') {
                has_active_hit = true;
                ++active_hits;
            }
        }
    }

    std::array<std::array<double, N>, N> score{};
    for (auto& row : score) row.fill(0.0);

    for (int len = 1; len <= 4; ++len) {
        if (rem[len] <= 0) continue;
        int orients = (len == 1) ? 1 : 2;
        for (int o = 0; o < orients; ++o) {
            bool vert = (o == 1);
            int rmax = vert ? (N - len + 1) : N;
            int cmax = vert ? N : (N - len + 1);
            for (int r = 0; r < rmax; ++r) {
                for (int c = 0; c < cmax; ++c) {
                    bool valid = true;
                    int hit_count = 0;
                    for (int k = 0; k < len; ++k) {
                        int rr = r + (vert ? k : 0);
                        int cc = c + (vert ? 0 : k);
                        if (op[rr][cc] == 'X' || op[rr][cc] == 'D') {
                            valid = false;
                            break;
                        }
                        if (op[rr][cc] == '*') ++hit_count;
                    }
                    if (!valid) continue;
                    // No-touch check against sunk ships (already cleared to 'X')
                    // and avoid touching orthogonal active hits that aren't part of this ship
                    if (has_active_hit) {
                        if (hit_count == 0) continue;
                        // In Russian Sea Battle, any active hit belongs to a single straight ship.
                        // If a cell is adjacent diagonally to an active hit, it can't be water-bridged.
                        double weight = static_cast<double>(rem[len]) * (1.0 + 10.0 * hit_count * hit_count);
                        for (int k = 0; k < len; ++k) {
                            int rr = r + (vert ? k : 0);
                            int cc = c + (vert ? 0 : k);
                            if (op[rr][cc] == ' ') {
                                score[rr][cc] += weight;
                            }
                        }
                    } else {
                        // Hunt mode: weight by remaining count and ship length so larger ships
                        // (which clear larger 8-connected halos) are found efficiently first.
                        double weight = static_cast<double>(rem[len]) * static_cast<double>(len);
                        for (int k = 0; k < len; ++k) {
                            int rr = r + (vert ? k : 0);
                            int cc = c + (vert ? 0 : k);
                            if (op[rr][cc] == ' ') {
                                score[rr][cc] += weight;
                            }
                        }
                    }
                }
            }
        }
    }

    // Small parity tie-breaker in hunt mode when max remaining ship >= 2
    int max_rem = 1;
    for (int len = 4; len >= 1; --len) {
        if (rem[len] > 0) {
            max_rem = len;
            break;
        }
    }

    double best_score = -1.0;
    int best_r = -1, best_c = -1;
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            if (op[r][c] != ' ') continue;
            double s = score[r][c];
            if (!has_active_hit && max_rem >= 2 && ((r + c) % max_rem == 0)) {
                s += 1e-3;
            }
            if (s > best_score) {
                best_score = s;
                best_r = r;
                best_c = c;
            }
        }
    }

    (void)active_hits;
    if (best_r >= 0) return {best_r, best_c};
    return pick_baseline_parity_hunt(op);
}

std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (char ch : s) {
        switch (ch) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default: out.push_back(ch); break;
        }
    }
    return out;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc < 3) {
        std::fprintf(stderr, "Usage: %s <seed> <policy: baseline_parity_hunt|tas_prob_density>\n", argv[0]);
        return 1;
    }
    uint64_t seed = std::strtoull(argv[1], nullptr, 10);
    std::string policy = argv[2];
    if (policy != "baseline_parity_hunt" && policy != "tas_prob_density") {
        std::fprintf(stderr, "Unknown policy: %s\n", policy.c_str());
        return 1;
    }

    auto t0 = std::chrono::steady_clock::now();

    std::vector<Ship> fleet = generate_fleet(seed);
    std::string setup_input = build_setup_input(fleet);

    // Silence SBGame stdout and feed setupFleet() via TerminalInput's C++17 inline queue
    std::ostringstream null_out;
    std::streambuf* old_cout = std::cout.rdbuf(null_out.rdbuf());
    TerminalInput::peerFd = -1;
    TerminalInput::pending = setup_input;
    TerminalInput::ended = true;

    SBGame defender;
    bool setup_err = defender.setupFleet();
    if (setup_err) {
        std::cout.rdbuf(old_cout);
        std::fprintf(stderr, "SBGame::setupFleet() rejected fleet for seed %llu\n",
                     static_cast<unsigned long long>(seed));
        return 3;
    }

    std::array<std::array<char, N>, N> op{};
    for (auto& row : op) row.fill(' ');
    std::array<int, 5> rem = {0, 4, 3, 2, 1};

    std::vector<std::string> actions;
    std::string outcomes;
    int hits = 0;
    int misses = 0;
    int ships_sunk = 0;
    int halo_cells_cleared = 0;
    bool solved = false;
    bool budget_exceeded = false;
    constexpr int MAX_SHOTS = 100;

    for (int step = 0; step < MAX_SHOTS; ++step) {
        auto [r, c] = (policy == "baseline_parity_hunt")
                          ? pick_baseline_parity_hunt(op)
                          : pick_tas_prob_density(op, rem);
        if (r < 0 || c < 0) {
            break;
        }
        char status = defender.getHitStatus(r, c);
        std::string act;
        act.push_back(static_cast<char>('A' + r));
        act.push_back(static_cast<char>('0' + c));
        actions.push_back(act);
        outcomes.push_back(status);

        if (status == 'X') {
            op[r][c] = 'X';
            ++misses;
        } else if (status == '#') {
            op[r][c] = '*';
            ++hits;
        } else if (status == 'D' || status == 'W') {
            ++hits;
            ++ships_sunk;
            int before_x = 0;
            for (const auto& row : op)
                for (char ch : row)
                    if (ch == 'X') ++before_x;
            int sunk_len = mark_sunk_and_clear_halo(op, r, c);
            int after_x = 0;
            for (const auto& row : op)
                for (char ch : row)
                    if (ch == 'X') ++after_x;
            halo_cells_cleared += (after_x - before_x);
            if (sunk_len >= 1 && sunk_len <= 4 && rem[sunk_len] > 0) {
                --rem[sunk_len];
            }
            if (status == 'W') {
                solved = true;
                break;
            }
        }
    }

    if (!solved && static_cast<int>(actions.size()) >= MAX_SHOTS) {
        budget_exceeded = true;
    }

    std::cout.rdbuf(old_cout);

    auto t1 = std::chrono::steady_clock::now();
    auto elapsed_us = std::chrono::duration_cast<std::chrono::microseconds>(t1 - t0).count();

    std::ostringstream board_oss;
    for (int r = 0; r < N; ++r) {
        for (int c = 0; c < N; ++c) {
            board_oss << (op[r][c] == ' ' ? '.' : op[r][c]);
        }
        if (r + 1 < N) board_oss << '\n';
    }

    std::ostringstream fleet_oss;
    for (size_t i = 0; i < fleet.size(); ++i) {
        if (i) fleet_oss << ',';
        fleet_oss << '"' << static_cast<char>('A' + fleet[i].r) << fleet[i].c
                  << (fleet[i].vertical ? 'V' : 'H') << fleet[i].len << '"';
    }

    std::ostringstream acts_oss;
    for (size_t i = 0; i < actions.size(); ++i) {
        if (i) acts_oss << ',';
        acts_oss << '"' << actions[i] << '"';
    }

    std::printf("{\n");
    std::printf("  \"seed\": %llu,\n", static_cast<unsigned long long>(seed));
    std::printf("  \"policy\": \"%s\",\n", policy.c_str());
    std::printf("  \"solved\": %s,\n", solved ? "true" : "false");
    std::printf("  \"budget_exceeded\": %s,\n", budget_exceeded ? "true" : "false");
    std::printf("  \"shots\": %zu,\n", actions.size());
    std::printf("  \"hits\": %d,\n", hits);
    std::printf("  \"misses\": %d,\n", misses);
    std::printf("  \"ships_sunk\": %d,\n", ships_sunk);
    std::printf("  \"halo_cells_cleared\": %d,\n", halo_cells_cleared);
    std::printf("  \"elapsed_us\": %lld,\n", static_cast<long long>(elapsed_us));
    std::printf("  \"fleet\": [%s],\n", fleet_oss.str().c_str());
    std::printf("  \"actions\": [%s],\n", acts_oss.str().c_str());
    std::printf("  \"outcomes\": \"%s\",\n", json_escape(outcomes).c_str());
    std::printf("  \"final_board\": \"%s\"\n", json_escape(board_oss.str()).c_str());
    std::printf("}\n");
    return 0;
}
