// Canonical C++20 shim driver for Skyb0rg007/wordle (commit 3510d42a85bc).
// Links directly against upstream wordle/src/wordle.cpp and wordle/include/wordle.hpp.
// Zero randomness, zero wall-clock dependency, 100% deterministic.

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <stdexcept>
#include <string>
#include <vector>

#include <wordle.hpp>

using wordle::Color;
using wordle::Response;
using wordle::State;
using wordle::Word;

namespace {

std::string word_to_str(const Word& w) {
    std::string s(5, '_');
    for (size_t i = 0; i < 5; ++i) {
        s[i] = (w[i] == 0xff) ? '_' : static_cast<char>('A' + w[i]);
    }
    return s;
}

std::string resp_to_str(const Response& r) {
    std::string s(5, '_');
    for (size_t i = 0; i < 5; ++i) {
        switch (r[i]) {
            case Color::GRAY:   s[i] = '_'; break;
            case Color::YELLOW: s[i] = 'Y'; break;
            case Color::GREEN:  s[i] = 'G'; break;
        }
    }
    return s;
}

bool is_all_green(const Response& r) {
    for (size_t i = 0; i < 5; ++i) {
        if (r[i] != Color::GREEN) return false;
    }
    return true;
}

// Standard 2-pass Wordle feedback (green first, then yellow with multiplicity tracking).
Response compute_response(const Word& guess, const Word& secret) {
    Response r;
    std::array<uint8_t, 26> remaining{};
    for (size_t i = 0; i < 5; ++i) {
        if (guess[i] == secret[i]) {
            r[i] = Color::GREEN;
        } else {
            remaining[secret[i]]++;
        }
    }
    for (size_t i = 0; i < 5; ++i) {
        if (r[i] != Color::GREEN && remaining[guess[i]] > 0) {
            r[i] = Color::YELLOW;
            remaining[guess[i]]--;
        }
    }
    return r;
}

// Base-3 encoding (0..242) for fast entropy bucket counting.
inline uint8_t pattern_code(const Word& guess, const Word& secret) {
    std::array<uint8_t, 5> cols{};
    std::array<uint8_t, 26> remaining{};
    for (size_t i = 0; i < 5; ++i) {
        if (guess[i] == secret[i]) {
            cols[i] = 2;
        } else {
            remaining[secret[i]]++;
        }
    }
    for (size_t i = 0; i < 5; ++i) {
        if (cols[i] == 0 && remaining[guess[i]] > 0) {
            cols[i] = 1;
            remaining[guess[i]]--;
        }
    }
    return static_cast<uint8_t>(
        cols[0] + cols[1] * 3 + cols[2] * 9 + cols[3] * 27 + cols[4] * 81
    );
}

std::string state_hex(const State& s) {
    std::ostringstream oss;
    s.serialize(oss);
    const std::string bytes = oss.str();
    static constexpr char kHex[] = "0123456789abcdef";
    std::string out;
    out.reserve(bytes.size() * 2);
    for (unsigned char c : bytes) {
        out.push_back(kHex[(c >> 4) & 0xf]);
        out.push_back(kHex[c & 0xf]);
    }
    return out;
}

std::vector<Word> load_dict(const std::string& path) {
    std::ifstream in(path);
    if (!in) {
        throw std::runtime_error("Cannot open word list: " + path);
    }
    std::vector<std::string> raw;
    std::string line;
    while (std::getline(in, line)) {
        // Trim whitespace/CR
        while (!line.empty() && (line.back() == '\r' || line.back() == ' ' || line.back() == '\t')) {
            line.pop_back();
        }
        if (line.size() != 5) continue;
        bool ok = true;
        for (char& ch : line) {
            if (ch >= 'a' && ch <= 'z') ch = static_cast<char>(ch - 'a' + 'A');
            if (ch < 'A' || ch > 'Z') {
                ok = false;
                break;
            }
        }
        if (ok) raw.push_back(line);
    }
    std::sort(raw.begin(), raw.end());
    raw.erase(std::unique(raw.begin(), raw.end()), raw.end());
    std::vector<Word> words;
    words.reserve(raw.size());
    for (const auto& s : raw) {
        words.emplace_back(s.c_str());
    }
    return words;
}

// Pure dictionary-level positional + unique-letter frequency probe pool (deterministic, zero target leakage).
std::vector<size_t> build_probe_pool(const std::vector<Word>& dict, size_t pool_size) {
    std::array<double, 26> freq{};
    std::array<std::array<double, 26>, 5> pos_freq{};
    for (const auto& w : dict) {
        std::array<bool, 26> seen{};
        for (size_t i = 0; i < 5; ++i) {
            pos_freq[i][w[i]] += 1.0;
            if (!seen[w[i]]) {
                seen[w[i]] = true;
                freq[w[i]] += 1.0;
            }
        }
    }
    std::vector<std::pair<double, size_t>> scored;
    scored.reserve(dict.size());
    for (size_t idx = 0; idx < dict.size(); ++idx) {
        const auto& w = dict[idx];
        std::array<bool, 26> seen{};
        double sc = 0.0;
        for (size_t i = 0; i < 5; ++i) {
            sc += pos_freq[i][w[i]] * 0.5;
            if (!seen[w[i]]) {
                seen[w[i]] = true;
                sc += freq[w[i]];
            }
        }
        scored.emplace_back(-sc, idx);
    }
    std::sort(scored.begin(), scored.end());
    const size_t n = std::min(pool_size, scored.size());
    std::vector<size_t> out;
    out.reserve(n);
    for (size_t i = 0; i < n; ++i) out.push_back(scored[i].second);
    return out;
}

double shannon_entropy(const Word& guess, const std::vector<Word>& dict, const std::vector<size_t>& cand_idx) {
    std::array<uint32_t, 243> bins{};
    for (size_t ci : cand_idx) {
        bins[pattern_code(guess, dict[ci])]++;
    }
    const double n = static_cast<double>(cand_idx.size());
    double h = 0.0;
    for (uint32_t c : bins) {
        if (c > 0) {
            const double p = static_cast<double>(c) / n;
            h -= p * std::log2(p);
        }
    }
    return h;
}

}  // namespace

int main(int argc, char** argv) {
    if (argc != 4) {
        std::cerr << "Usage: " << argv[0] << " <words.txt> <target_5letter> <policy: baseline|tas_opt>\n";
        return 2;
    }
    const std::string words_path = argv[1];
    std::string target_str = argv[2];
    const std::string policy = argv[3];

    if (target_str.size() != 5) {
        std::cerr << "Target must be 5 ASCII letters.\n";
        return 2;
    }
    for (char& ch : target_str) {
        if (ch >= 'a' && ch <= 'z') ch = static_cast<char>(ch - 'a' + 'A');
        if (ch < 'A' || ch > 'Z') {
            std::cerr << "Target must be 5 ASCII letters.\n";
            return 2;
        }
    }
    if (policy != "baseline" && policy != "tas_opt") {
        std::cerr << "Policy must be baseline or tas_opt.\n";
        return 2;
    }

    const std::vector<Word> dict = load_dict(words_path);
    const Word target(target_str.c_str());

    bool target_in_dict = false;
    for (const auto& w : dict) {
        if (w == target) {
            target_in_dict = true;
            break;
        }
    }
    if (!target_in_dict) {
        std::cerr << "Target word not in dictionary: " << target_str << "\n";
        return 2;
    }

    std::vector<size_t> cand_idx;
    cand_idx.reserve(dict.size());
    for (size_t i = 0; i < dict.size(); ++i) cand_idx.push_back(i);

    std::vector<size_t> probe_pool;
    if (policy == "tas_opt") {
        probe_pool = build_probe_pool(dict, 256);
    }

    constexpr int kMaxGuesses = 6;
    State state;
    bool solved = false;
    int guesses_used = 0;

    struct StepRecord {
        int turn;
        std::string guess;
        std::string response;
        size_t cand_before;
        size_t cand_after;
        std::string state_hex;
        double entropy_bits;
        bool in_candidates;
    };
    std::vector<StepRecord> steps;

    for (int turn = 1; turn <= kMaxGuesses; ++turn) {
        const size_t cand_before = cand_idx.size();
        size_t chosen_idx = 0;
        double chosen_entropy = 0.0;
        bool chosen_in_cand = false;

        if (policy == "baseline") {
            chosen_idx = cand_idx.front();
            chosen_in_cand = true;
        } else {
            if (cand_idx.size() <= 2) {
                chosen_idx = cand_idx.front();
                chosen_in_cand = true;
                chosen_entropy = (cand_idx.size() == 2) ? 1.0 : 0.0;
            } else {
                // Build deterministic probe list: top-256 dictionary frequency words
                // plus all remaining candidates (capped at 600 if very large on turn 2).
                std::vector<uint8_t> is_cand(dict.size(), 0);
                for (size_t ci : cand_idx) is_cand[ci] = 1;

                std::vector<uint8_t> seen_probe(dict.size(), 0);
                std::vector<size_t> probes;
                probes.reserve(probe_pool.size() + cand_idx.size());
                for (size_t pi : probe_pool) {
                    if (!seen_probe[pi]) {
                        seen_probe[pi] = 1;
                        probes.push_back(pi);
                    }
                }
                if (turn >= 2) {
                    if (cand_idx.size() <= 600) {
                        for (size_t ci : cand_idx) {
                            if (!seen_probe[ci]) {
                                seen_probe[ci] = 1;
                                probes.push_back(ci);
                            }
                        }
                    } else {
                        for (size_t k = 0; k < 600; ++k) {
                            const size_t ci = cand_idx[k];
                            if (!seen_probe[ci]) {
                                seen_probe[ci] = 1;
                                probes.push_back(ci);
                            }
                        }
                    }
                }
                std::sort(probes.begin(), probes.end());

                double best_h = -1.0;
                bool best_in_c = false;
                size_t best_i = cand_idx.front();

                for (size_t pi : probes) {
                    const double h = shannon_entropy(dict[pi], dict, cand_idx);
                    const bool in_c = (is_cand[pi] != 0);
                    const bool better =
                        (h > best_h + 1e-12) ||
                        (std::fabs(h - best_h) <= 1e-12 && in_c && !best_in_c) ||
                        (std::fabs(h - best_h) <= 1e-12 && in_c == best_in_c && pi < best_i);
                    if (better) {
                        best_h = h;
                        best_in_c = in_c;
                        best_i = pi;
                    }
                }
                chosen_idx = best_i;
                chosen_entropy = best_h;
                chosen_in_cand = best_in_c;
            }
        }

        const Word& guess = dict[chosen_idx];
        const Response resp = compute_response(guess, target);
        guesses_used = turn;

        if (!state.update(guess, resp)) {
            std::cerr << "ERROR: upstream wordle::State::update returned false on guess "
                      << word_to_str(guess) << " resp " << resp_to_str(resp) << "\n";
            return 1;
        }

        std::vector<size_t> next_cand;
        next_cand.reserve(cand_idx.size());
        for (size_t ci : cand_idx) {
            if (state.matches(dict[ci])) {
                next_cand.push_back(ci);
            }
        }
        cand_idx.swap(next_cand);

        steps.push_back(StepRecord{
            turn,
            word_to_str(guess),
            resp_to_str(resp),
            cand_before,
            cand_idx.size(),
            state_hex(state),
            chosen_entropy,
            chosen_in_cand,
        });

        if (is_all_green(resp)) {
            solved = true;
            break;
        }
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "{\n";
    std::cout << "  \"target\": \"" << target_str << "\",\n";
    std::cout << "  \"policy\": \"" << policy << "\",\n";
    std::cout << "  \"dict_size\": " << dict.size() << ",\n";
    std::cout << "  \"max_guesses\": " << kMaxGuesses << ",\n";
    std::cout << "  \"solved\": " << (solved ? "true" : "false") << ",\n";
    std::cout << "  \"guesses_used\": " << guesses_used << ",\n";
    std::cout << "  \"final_candidates_remaining\": " << cand_idx.size() << ",\n";
    std::cout << "  \"final_state_hex\": \"" << state_hex(state) << "\",\n";
    std::cout << "  \"steps\": [\n";
    for (size_t i = 0; i < steps.size(); ++i) {
        const auto& st = steps[i];
        std::cout << "    {\"turn\": " << st.turn
                  << ", \"guess\": \"" << st.guess
                  << "\", \"response\": \"" << st.response
                  << "\", \"cand_before\": " << st.cand_before
                  << ", \"cand_after\": " << st.cand_after
                  << ", \"in_candidates\": " << (st.in_candidates ? "true" : "false")
                  << ", \"entropy_bits\": " << st.entropy_bits
                  << ", \"state_hex\": \"" << st.state_hex << "\"}"
                  << (i + 1 < steps.size() ? "," : "") << "\n";
    }
    std::cout << "  ]\n";
    std::cout << "}\n";
    return 0;
}
