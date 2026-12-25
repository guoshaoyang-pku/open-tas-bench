// Adapter harness wrapping calincru/15-Puzzle (commit 1628b41a4c55932b25d1f40a200ab813c1bbb302, MIT)
// Uses upstream Puzzle15::Board directly (avoiding TestClient.cc's assert(isGoal()) and
// noting upstream Solver.cc is an unimplemented stub and Board::manhattan/hamming include tile 0).
#include "Board.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <limits>
#include <queue>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

using namespace Puzzle15;

static constexpr int N = 4;
static constexpr int NN = 16;
static constexpr uint64_t GOAL_PACKED = 0x123456789ABCDEF0ULL;

static const int DR[4] = {-1, 1, 0, 0};
static const int DC[4] = {0, 0, -1, 1};
static const char DMOVE[4] = {'U', 'D', 'L', 'R'};
static const int OPP[4] = {1, 0, 3, 2};

static int MD[16][16]; // [tile][pos]

static void init_tables() {
    for (int tile = 1; tile < 16; ++tile) {
        int gr = (tile - 1) / N;
        int gc = (tile - 1) % N;
        for (int pos = 0; pos < 16; ++pos) {
            int r = pos / N;
            int c = pos % N;
            MD[tile][pos] = std::abs(r - gr) + std::abs(c - gc);
        }
    }
    for (int pos = 0; pos < 16; ++pos) MD[0][pos] = 0;
}

static inline uint64_t pack_board(const std::array<uint8_t, 16>& b) {
    uint64_t k = 0;
    for (int i = 0; i < 16; ++i) {
        k = (k << 4) | (b[i] & 0xFU);
    }
    return k;
}

static inline bool is_solvable(const std::array<uint8_t, 16>& b) {
    int inv = 0;
    int blank_row_from_bottom = 0;
    for (int i = 0; i < 16; ++i) {
        if (b[i] == 0) {
            blank_row_from_bottom = N - (i / N);
            continue;
        }
        for (int j = i + 1; j < 16; ++j) {
            if (b[j] != 0 && b[i] > b[j]) ++inv;
        }
    }
    // For even N=4: solvable iff (blank row from bottom is even) == (inversions is odd)
    return (blank_row_from_bottom % 2 == 0) == (inv % 2 == 1);
}

static inline int manhattan_exact(const std::array<uint8_t, 16>& b) {
    int h = 0;
    for (int i = 0; i < 16; ++i) {
        h += MD[b[i]][i];
    }
    return h;
}

static inline int linear_conflict(const std::array<uint8_t, 16>& b) {
    int lc = 0;
    // Rows
    for (int r = 0; r < N; ++r) {
        int base = r * N;
        for (int c1 = 0; c1 < N; ++c1) {
            int t1 = b[base + c1];
            if (t1 == 0 || (t1 - 1) / N != r) continue;
            int g1 = (t1 - 1) % N;
            for (int c2 = c1 + 1; c2 < N; ++c2) {
                int t2 = b[base + c2];
                if (t2 == 0 || (t2 - 1) / N != r) continue;
                int g2 = (t2 - 1) % N;
                if (g1 > g2) lc += 2;
            }
        }
    }
    // Columns
    for (int c = 0; c < N; ++c) {
        for (int r1 = 0; r1 < N; ++r1) {
            int t1 = b[r1 * N + c];
            if (t1 == 0 || (t1 - 1) % N != c) continue;
            int g1 = (t1 - 1) / N;
            for (int r2 = r1 + 1; r2 < N; ++r2) {
                int t2 = b[r2 * N + c];
                if (t2 == 0 || (t2 - 1) % N != c) continue;
                int g2 = (t2 - 1) / N;
                if (g1 > g2) lc += 2;
            }
        }
    }
    return lc;
}

static inline int heuristic_mlc(const std::array<uint8_t, 16>& b) {
    return manhattan_exact(b) + linear_conflict(b);
}

static inline std::array<uint8_t, 16> apply_move_arr(const std::array<uint8_t, 16>& b, int blank, int dir, int& next_blank) {
    int r = blank / N, c = blank % N;
    int nr = r + DR[dir], nc = c + DC[dir];
    next_blank = nr * N + nc;
    auto nb = b;
    nb[blank] = nb[next_blank];
    nb[next_blank] = 0;
    return nb;
}

struct GreedyNode {
    int h;
    int g;
    uint32_t id;
    bool operator>(const GreedyNode& o) const {
        if (h != o.h) return h > o.h;
        return g > o.g;
    }
};

struct GreedyRecord {
    std::array<uint8_t, 16> state;
    uint8_t blank;
    int32_t parent;
    int8_t move;
    int16_t g;
};

static bool solve_greedy(
    const std::array<uint8_t, 16>& start,
    uint64_t node_cap,
    int max_moves,
    std::string& out_actions,
    uint64_t& out_expanded,
    std::array<uint8_t, 16>& out_final,
    std::string& out_reason
) {
    out_expanded = 0;
    out_actions.clear();
    out_final = start;
    uint64_t start_k = pack_board(start);
    if (start_k == GOAL_PACKED) {
        out_reason = "solved";
        return true;
    }
    uint8_t start_blank = 0;
    for (int i = 0; i < 16; ++i) if (start[i] == 0) start_blank = (uint8_t)i;

    std::vector<GreedyRecord> records;
    records.reserve(std::min<uint64_t>(node_cap + 16, 200000));
    records.push_back({start, start_blank, -1, -1, 0});

    std::priority_queue<GreedyNode, std::vector<GreedyNode>, std::greater<GreedyNode>> pq;
    std::unordered_set<uint64_t> visited;
    visited.reserve(std::min<uint64_t>(node_cap * 2, 400000));
    visited.insert(start_k);

    int h0 = manhattan_exact(start);
    pq.push({h0, 0, 0});

    int best_h = h0;
    uint32_t best_id = 0;

    while (!pq.empty()) {
        GreedyNode cur = pq.top();
        pq.pop();
        ++out_expanded;

        const GreedyRecord rec = records[cur.id];
        if (cur.h < best_h || (cur.h == best_h && rec.g < records[best_id].g)) {
            best_h = cur.h;
            best_id = cur.id;
        }
        if (pack_board(rec.state) == GOAL_PACKED) {
            std::string path;
            int32_t idx = (int32_t)cur.id;
            while (records[idx].parent != -1) {
                path.push_back(DMOVE[records[idx].move]);
                idx = records[idx].parent;
            }
            std::reverse(path.begin(), path.end());
            out_actions = path;
            out_final = rec.state;
            out_reason = "solved";
            return true;
        }
        if (out_expanded >= node_cap) {
            break;
        }
        if (rec.g >= max_moves) {
            continue;
        }

        int r = rec.blank / N, c = rec.blank % N;
        for (int d = 0; d < 4; ++d) {
            int nr = r + DR[d], nc = c + DC[d];
            if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
            int nb_blank = 0;
            auto nstate = apply_move_arr(rec.state, rec.blank, d, nb_blank);
            uint64_t nk = pack_board(nstate);
            if (visited.find(nk) != visited.end()) continue;
            visited.insert(nk);
            int nh = manhattan_exact(nstate);
            uint32_t nid = (uint32_t)records.size();
            records.push_back({nstate, (uint8_t)nb_blank, (int32_t)cur.id, (int8_t)d, (int16_t)(rec.g + 1)});
            pq.push({nh, rec.g + 1, nid});
        }
    }

    // Reconstruct path to best reached state honestly
    std::string path;
    int32_t idx = (int32_t)best_id;
    while (records[idx].parent != -1) {
        path.push_back(DMOVE[records[idx].move]);
        idx = records[idx].parent;
    }
    std::reverse(path.begin(), path.end());
    out_actions = path;
    out_final = records[best_id].state;
    out_reason = "node_cap";
    return false;
}

struct IdaContext {
    std::array<uint8_t, 16> board{};
    uint8_t path[120]{};
    int found_len = 0;
    uint64_t expanded = 0;
    uint64_t node_cap = 0;
    bool hit_cap = false;
    bool solved = false;
};

static int ida_dfs(IdaContext& ctx, int blank, int g, int bound, int prev_dir, int md) {
    if (ctx.hit_cap) return std::numeric_limits<int>::max();
    ++ctx.expanded;
    if (ctx.expanded >= ctx.node_cap) {
        ctx.hit_cap = true;
        return std::numeric_limits<int>::max();
    }
    int lc = linear_conflict(ctx.board);
    int f = g + md + lc;
    if (f > bound) return f;
    if (md == 0) {
        ctx.solved = true;
        ctx.found_len = g;
        return -1;
    }

    int min_next = std::numeric_limits<int>::max();
    int r = blank / N, c = blank % N;
    for (int d = 0; d < 4; ++d) {
        if (prev_dir != -1 && d == OPP[prev_dir]) continue;
        int nr = r + DR[d], nc = c + DC[d];
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
        int nb = nr * N + nc;
        uint8_t tile = ctx.board[nb];
        int new_md = md - MD[tile][nb] + MD[tile][blank];

        ctx.board[blank] = tile;
        ctx.board[nb] = 0;
        ctx.path[g] = (uint8_t)d;

        int t = ida_dfs(ctx, nb, g + 1, bound, d, new_md);
        if (t == -1) return -1;
        if (t < min_next) min_next = t;

        ctx.board[nb] = tile;
        ctx.board[blank] = 0;
        if (ctx.hit_cap) return std::numeric_limits<int>::max();
    }
    return min_next;
}

static bool solve_idastar(
    const std::array<uint8_t, 16>& start,
    uint64_t node_cap,
    std::string& out_actions,
    uint64_t& out_expanded,
    std::array<uint8_t, 16>& out_final,
    std::string& out_reason
) {
    IdaContext ctx;
    ctx.board = start;
    ctx.node_cap = node_cap;
    int blank = 0;
    for (int i = 0; i < 16; ++i) if (start[i] == 0) blank = i;
    int md0 = manhattan_exact(start);
    int bound = md0 + linear_conflict(start);

    while (bound <= 80) {
        int t = ida_dfs(ctx, blank, 0, bound, -1, md0);
        if (t == -1) {
            out_actions.clear();
            out_actions.reserve(ctx.found_len);
            for (int i = 0; i < ctx.found_len; ++i) out_actions.push_back(DMOVE[ctx.path[i]]);
            out_expanded = ctx.expanded;
            out_final = ctx.board;
            out_reason = "solved";
            return true;
        }
        if (ctx.hit_cap || t == std::numeric_limits<int>::max()) {
            break;
        }
        bound = t;
    }

    out_actions.clear();
    out_expanded = ctx.expanded;
    out_final = start;
    out_reason = ctx.hit_cap ? "node_cap" : "unsolvable";
    return false;
}

static bool verify_via_upstream_board(
    const std::vector<int>& init_blocks,
    const std::string& actions,
    bool expect_goal,
    bool& goal_ok
) {
    Board cur(init_blocks, N);
    if (cur.dimension() != N) return false;

    std::vector<int> state = init_blocks;
    for (char ch : actions) {
        int dir = -1;
        for (int d = 0; d < 4; ++d) if (DMOVE[d] == ch) dir = d;
        if (dir == -1) return false;

        int blank = -1;
        for (int i = 0; i < 16; ++i) if (state[i] == 0) blank = i;
        if (blank < 0) return false;
        int r = blank / N, c = blank % N;
        int nr = r + DR[dir], nc = c + DC[dir];
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) return false;
        int nb = nr * N + nc;
        std::swap(state[blank], state[nb]);
        Board expected(state, N);

        Queue<Board> neigh = cur.neighbours();
        bool found = false;
        while (!neigh.isEmpty()) {
            Board cand = neigh.dequeue();
            if (cand == expected) {
                found = true;
            }
        }
        if (!found) return false;
        cur = expected;
    }
    goal_ok = cur.isGoal();
    if (expect_goal && !goal_ok) return false;
    return true;
}

static std::string board_to_csv(const std::array<uint8_t, 16>& b) {
    std::ostringstream os;
    for (int i = 0; i < 16; ++i) {
        if (i > 0) os << ' ';
        os << (int)b[i];
    }
    return os.str();
}

int main(int argc, char** argv) {
    init_tables();

    std::string tiles_str;
    std::string solver = "idastar";
    uint64_t node_cap = 0;
    int max_moves = 250;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--tiles" && i + 1 < argc) tiles_str = argv[++i];
        else if (a == "--solver" && i + 1 < argc) solver = argv[++i];
        else if (a == "--node-cap" && i + 1 < argc) node_cap = std::stoull(argv[++i]);
        else if (a == "--max-moves" && i + 1 < argc) max_moves = std::stoi(argv[++i]);
    }

    if (tiles_str.empty()) {
        std::cerr << "Missing --tiles\n";
        return 1;
    }
    if (node_cap == 0) {
        node_cap = (solver == "greedy") ? 15000ULL : 500000000ULL;
    }

    std::istringstream iss(tiles_str);
    std::vector<int> init_blocks;
    std::array<uint8_t, 16> start{};
    int v = 0;
    while (iss >> v) init_blocks.push_back(v);
    if (init_blocks.size() != 16) {
        std::cerr << "Expected 16 tiles, got " << init_blocks.size() << "\n";
        return 1;
    }
    for (int i = 0; i < 16; ++i) start[i] = (uint8_t)init_blocks[i];

    Board upstream_init(init_blocks, N);
    int upstream_md_buggy = upstream_init.manhattan();
    int upstream_hamming_buggy = upstream_init.hamming();
    int init_md = manhattan_exact(start);
    int init_lc = linear_conflict(start);
    bool solvable = is_solvable(start);

    std::string actions;
    std::string reason;
    uint64_t expanded = 0;
    std::array<uint8_t, 16> final_state = start;
    bool solved = false;
    bool exact_optimal = false;

    auto t0 = std::chrono::steady_clock::now();
    if (!solvable) {
        reason = "unsolvable";
    } else if (solver == "greedy") {
        solved = solve_greedy(start, node_cap, max_moves, actions, expanded, final_state, reason);
        exact_optimal = false;
    } else if (solver == "idastar") {
        solved = solve_idastar(start, node_cap, actions, expanded, final_state, reason);
        exact_optimal = solved;
    } else {
        std::cerr << "Unknown solver: " << solver << "\n";
        return 1;
    }
    auto t1 = std::chrono::steady_clock::now();
    double solve_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();

    bool upstream_goal_ok = false;
    bool upstream_replay_ok = verify_via_upstream_board(init_blocks, actions, solved, upstream_goal_ok);

    std::cout << std::fixed << std::setprecision(3)
              << "{"
              << "\"solved\":" << (solved ? "true" : "false") << ","
              << "\"solvable\":" << (solvable ? "true" : "false") << ","
              << "\"exact_optimal\":" << (exact_optimal ? "true" : "false") << ","
              << "\"solver\":\"" << solver << "\","
              << "\"moves\":" << actions.size() << ","
              << "\"actions\":\"" << actions << "\","
              << "\"expanded_nodes\":" << expanded << ","
              << "\"solve_ms\":" << solve_ms << ","
              << "\"init_manhattan\":" << init_md << ","
              << "\"init_linear_conflict\":" << init_lc << ","
              << "\"init_h_mlc\":" << (init_md + init_lc) << ","
              << "\"upstream_board_manhattan_buggy\":" << upstream_md_buggy << ","
              << "\"upstream_board_hamming_buggy\":" << upstream_hamming_buggy << ","
              << "\"upstream_replay_verified\":" << (upstream_replay_ok ? "true" : "false") << ","
              << "\"upstream_goal_verified\":" << (upstream_goal_ok ? "true" : "false") << ","
              << "\"final_state\":\"" << board_to_csv(final_state) << "\","
              << "\"termination_reason\":\"" << reason << "\""
              << "}\n";
    return 0;
}
