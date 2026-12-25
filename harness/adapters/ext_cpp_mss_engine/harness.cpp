#include <cstdint>
#include <iostream>
#include <string>
#include <utility>
#include <vector>

#include "algo/winrate_engine/safe.h"
#include "algo/winrate_engine/winrate.h"
#include "game/game.h"

using mss::Game;
using mss::U128;
using mss::WinRate;
using mss::probability::ObservedBoard;

static std::string state_name(Game::State st) {
    switch (st) {
        case Game::State::Won: return "Won";
        case Game::State::Lost: return "Lost";
        default: return "Running";
    }
}

static void print_json_result(
    int rows, int cols, int mines, std::uint64_t seed,
    U128 actual_seed, int first_x, int first_y, const std::string &agent,
    const Game &game,
    const std::vector<std::pair<int, int>> &actions,
    const std::vector<int> &outcomes,
    int safe_guesses, int heuristic_moves, int engine_calls
) {
    const int total_safe = rows * cols - mines;
    const int rem_safe = game.position().remainingSafe();
    const int safe_rev = total_safe - rem_safe;
    const bool solved = (game.state() == Game::State::Won);

    std::cout << "{";
    std::cout << "\"rows\":" << rows
              << ",\"cols\":" << cols
              << ",\"mines\":" << mines
              << ",\"seed\":" << seed
              << ",\"actual_seed_lo\":\"" << actual_seed.lo << "\""
              << ",\"actual_seed_hi\":\"" << actual_seed.hi << "\""
              << ",\"first_x\":" << first_x
              << ",\"first_y\":" << first_y
              << ",\"agent\":\"" << agent << "\""
              << ",\"state\":\"" << state_name(game.state()) << "\""
              << ",\"solved\":" << (solved ? "true" : "false")
              << ",\"clicks\":" << game.clicks()
              << ",\"total_safe\":" << total_safe
              << ",\"safe_revealed\":" << safe_rev
              << ",\"remaining_safe\":" << rem_safe
              << ",\"safe_moves\":" << safe_guesses
              << ",\"guess_or_engine_moves\":" << heuristic_moves
              << ",\"engine_calls\":" << engine_calls;

    std::cout << ",\"actions\":[";
    for (std::size_t i = 0; i < actions.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << "[" << actions[i].first << "," << actions[i].second << "]";
    }
    std::cout << "],\"outcomes\":[";
    for (std::size_t i = 0; i < outcomes.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << outcomes[i];
    }
    std::cout << "]}\n";
}

int main(int argc, char **argv) {
    if (argc < 8) {
        std::cerr << "Usage:\n"
                  << "  mss_harness run <rows> <cols> <mines> <seed> <first_x> <first_y> <agent>\n"
                  << "  mss_harness replay <rows> <cols> <mines> <seed> <first_x> <first_y>\n";
        return 2;
    }

    const std::string mode = argv[1];
    const int rows = std::stoi(argv[2]);
    const int cols = std::stoi(argv[3]);
    const int mines = std::stoi(argv[4]);
    const std::uint64_t seed = std::stoull(argv[5]);
    const int first_x = std::stoi(argv[6]);
    const int first_y = std::stoi(argv[7]);

    Game game(rows, cols, mines, U128{seed, 0ULL});
    const int first_cell = first_y * cols + first_x;
    const U128 actual_seed = game.generate(first_cell);

    std::vector<std::pair<int, int>> actions;
    std::vector<int> outcomes;
    int safe_moves = 0;
    int guess_or_engine_moves = 0;
    int engine_calls = 0;

    if (mode == "replay") {
        int x, y;
        while (std::cin >> x >> y) {
            if (game.state() != Game::State::Running) break;
            const int res = game.play(x, y);
            actions.push_back({x, y});
            outcomes.push_back(res);
        }
        print_json_result(rows, cols, mines, seed, actual_seed, first_x, first_y, "replay",
                          game, actions, outcomes, 0, 0, 0);
        return 0;
    }

    if (mode != "run" || argc < 9) {
        std::cerr << "Invalid mode or missing agent\n";
        return 2;
    }
    const std::string agent = argv[8];

    // First click
    {
        const int res = game.play(first_x, first_y);
        actions.push_back({first_x, first_y});
        outcomes.push_back(res);
    }

    mss::winrate::Safe safe_finder;
    WinRate winrate;
    WinRate::Config wr_cfg;
    wr_cfg.exact = mss::winrate::BruteForce::Config{
        10000, // layoutLimit
        1,     // threads (strict determinism)
        mss::winrate::BruteForce::Config::RootMode::Best,
        64ULL << 20
    };
    mss::vector<ObservedBoard::CellId> recs;

    while (game.state() == Game::State::Running) {
        recs.clear();
        if (agent == "baseline_safe_scan") {
            if (safe_finder.recommend(game.position(), game.positions(), recs) && recs.size > 0) {
                const int cell = recs[0];
                const auto [r, c] = game.position().board.pos(cell);
                const int res = game.play(c, r);
                actions.push_back({c, r});
                outcomes.push_back(res);
                ++safe_moves;
            } else {
                // Row-major scanline guess on first Hidden/ForcedSafe cell
                bool played = false;
                for (int r = 0; r < rows && !played; ++r) {
                    for (int c = 0; c < cols && !played; ++c) {
                        const auto st = game.position().board.cells[r][c];
                        if (st == ObservedBoard::CellState::Hidden ||
                            st == ObservedBoard::CellState::ForcedSafe) {
                            const int res = game.play(c, r);
                            actions.push_back({c, r});
                            outcomes.push_back(res);
                            ++guess_or_engine_moves;
                            played = true;
                        }
                    }
                }
                if (!played) break;
            }
        } else if (agent == "tas_winrate_lowrisk") {
            // Fast deterministic WinRate: Safe -> BruteForce exact endgame -> LowRisk
            ++engine_calls;
            winrate.recommend(game.position(), game.positions(), wr_cfg, recs);
            if (recs.size == 0) break;
            const int cell = recs[0];
            const auto [r, c] = game.position().board.pos(cell);
            const int res = game.play(c, r);
            actions.push_back({c, r});
            outcomes.push_back(res);
            ++guess_or_engine_moves;
        } else if (agent == "tas_winrate_anytime") {
            WinRate::Config acfg = wr_cfg;
            mss::winrate::AnytimeSearch::Config asearch{};
            asearch.rootWidth = 6;
            asearch.secondWidth = 4;
            asearch.deeperWidth = 2;
            asearch.templatePrefix = 4;
            asearch.recommendationBudget = 600;
            acfg.anytime = asearch;
            ++engine_calls;
            winrate.recommend(game.position(), game.positions(), acfg, recs);
            if (recs.size == 0) break;
            const int cell = recs[0];
            const auto [r, c] = game.position().board.pos(cell);
            const int res = game.play(c, r);
            actions.push_back({c, r});
            outcomes.push_back(res);
            ++guess_or_engine_moves;
        } else {
            std::cerr << "Unknown agent: " << agent << "\n";
            return 2;
        }
    }

    print_json_result(rows, cols, mines, seed, actual_seed, first_x, first_y, agent,
                      game, actions, outcomes, safe_moves, guess_or_engine_moves, engine_calls);
    return 0;
}
