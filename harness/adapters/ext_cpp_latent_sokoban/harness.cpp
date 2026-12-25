// Independent deterministic Sokoban replay simulator + exact/weighted A* move-optimal solver
// for open-tas-bench adapter: ext_cpp_latent_sokoban
// Upstream repo: Lulzx/latent-sokoban (MIT, commit 5348513f)
// Native C reverse-BFS labeller (csrc/label_impl.c) provides independent exact optimality proofs on 8x8 <=4-crate boards.

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <queue>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

constexpr int DX[4] = {0, 0, -1, 1};
constexpr int DY[4] = {-1, 1, 0, 0};
constexpr char DC_LOWER[4] = {'u', 'd', 'l', 'r'};
constexpr char DC_UPPER[4] = {'U', 'D', 'L', 'R'};

int char_to_dir(char c) {
    switch (c) {
        case 'u': case 'U': return 0;
        case 'd': case 'D': return 1;
        case 'l': case 'L': return 2;
        case 'r': case 'R': return 3;
        default: return -1;
    }
}

struct Level {
    int w = 0, h = 0;
    std::vector<uint8_t> wall;
    std::vector<uint8_t> goal;
    std::vector<int> goals;
    std::vector<int> init_boxes;
    int init_player = -1;

    inline int idx(int x, int y) const { return y * w + x; }
    inline bool in_bounds(int x, int y) const { return x >= 0 && y >= 0 && x < w && y < h; }
};

Level load_level(const std::string& path) {
    std::ifstream ifs(path);
    if (!ifs) throw std::runtime_error("Cannot open map file: " + path);
    std::vector<std::string> lines;
    std::string line;
    while (std::getline(ifs, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        bool has_map_char = false;
        for (char c : line) {
            if (c == '#' || c == '@' || c == '+' || c == '$' || c == '*' || c == '.') {
                has_map_char = true;
                break;
            }
        }
        if (has_map_char) lines.push_back(line);
    }
    Level lv;
    lv.h = static_cast<int>(lines.size());
    for (const auto& l : lines) lv.w = std::max(lv.w, static_cast<int>(l.size()));
    lv.wall.assign(lv.w * lv.h, 0);
    lv.goal.assign(lv.w * lv.h, 0);
    for (int y = 0; y < lv.h; ++y) {
        for (int x = 0; x < lv.w; ++x) {
            char c = (x < static_cast<int>(lines[y].size())) ? lines[y][x] : ' ';
            int cell = lv.idx(x, y);
            switch (c) {
                case '#': lv.wall[cell] = 1; break;
                case '.': lv.goal[cell] = 1; lv.goals.push_back(cell); break;
                case '$': lv.init_boxes.push_back(cell); break;
                case '*': lv.goal[cell] = 1; lv.goals.push_back(cell); lv.init_boxes.push_back(cell); break;
                case '@': lv.init_player = cell; break;
                case '+': lv.goal[cell] = 1; lv.goals.push_back(cell); lv.init_player = cell; break;
                default: break;
            }
        }
    }
    std::sort(lv.init_boxes.begin(), lv.init_boxes.end());
    if (lv.init_player < 0) throw std::runtime_error("Map has no player (@ or +): " + path);
    return lv;
}

struct ReplayResult {
    bool solved = false;
    bool illegal = false;
    int illegal_step = -1;
    int moves = 0;
    int pushes = 0;
    int boxes_on_goal = 0;
    int total_boxes = 0;
    std::string canonical_moves;
};

ReplayResult replay_level(const Level& lv, const std::string& moves_str) {
    ReplayResult res;
    res.total_boxes = static_cast<int>(lv.init_boxes.size());
    int player = lv.init_player;
    std::vector<uint8_t> has_box(lv.w * lv.h, 0);
    for (int b : lv.init_boxes) has_box[b] = 1;

    for (size_t i = 0; i < moves_str.size(); ++i) {
        char ch = moves_str[i];
        if (ch == ' ' || ch == '\n' || ch == '\r' || ch == '\t') continue;
        int d = char_to_dir(ch);
        if (d < 0) { res.illegal = true; res.illegal_step = res.moves; break; }
        int px = player % lv.w, py = player / lv.w;
        int nx = px + DX[d], ny = py + DY[d];
        if (!lv.in_bounds(nx, ny) || lv.wall[lv.idx(nx, ny)]) {
            res.illegal = true; res.illegal_step = res.moves; break;
        }
        int nc = lv.idx(nx, ny);
        bool pushed = false;
        if (has_box[nc]) {
            int bx = nx + DX[d], by = ny + DY[d];
            if (!lv.in_bounds(bx, by) || lv.wall[lv.idx(bx, by)] || has_box[lv.idx(bx, by)]) {
                res.illegal = true; res.illegal_step = res.moves; break;
            }
            int bc = lv.idx(bx, by);
            has_box[nc] = 0;
            has_box[bc] = 1;
            pushed = true;
            res.pushes++;
        }
        player = nc;
        res.moves++;
        res.canonical_moves.push_back(pushed ? DC_UPPER[d] : DC_LOWER[d]);
    }
    int on_goal = 0;
    for (int c = 0; c < lv.w * lv.h; ++c) {
        if (has_box[c] && lv.goal[c]) on_goal++;
    }
    res.boxes_on_goal = on_goal;
    res.solved = (!res.illegal && on_goal == res.total_boxes && res.total_boxes > 0);
    return res;
}

struct HeuristicData {
    int n_cells = 0, n_goals = 0;
    std::vector<std::vector<int>> dist_to_goal;
    std::vector<uint8_t> dead_cell;
};

HeuristicData build_heuristic(const Level& lv) {
    HeuristicData hd;
    hd.n_cells = lv.w * lv.h;
    hd.n_goals = static_cast<int>(lv.goals.size());
    hd.dead_cell.assign(hd.n_cells, 1);
    hd.dist_to_goal.assign(hd.n_goals, std::vector<int>(hd.n_cells, 1000000));

    for (int g = 0; g < hd.n_goals; ++g) {
        int gc = lv.goals[g];
        auto& dist = hd.dist_to_goal[g];
        std::queue<int> q;
        dist[gc] = 0;
        hd.dead_cell[gc] = 0;
        q.push(gc);
        while (!q.empty()) {
            int c = q.front(); q.pop();
            int x = c % lv.w, y = c / lv.w;
            for (int d = 0; d < 4; ++d) {
                int bx = x + DX[d], by = y + DY[d];
                int px = x + 2 * DX[d], py = y + 2 * DY[d];
                if (!lv.in_bounds(bx, by) || !lv.in_bounds(px, py)) continue;
                int bc = lv.idx(bx, by), pc = lv.idx(px, py);
                if (lv.wall[bc] || lv.wall[pc]) continue;
                if (dist[bc] > dist[c] + 1) {
                    dist[bc] = dist[c] + 1;
                    hd.dead_cell[bc] = 0;
                    q.push(bc);
                }
            }
        }
    }
    return hd;
}

struct StateKey {
    uint16_t player;
    uint8_t nb;
    std::array<uint16_t, 12> boxes;
    bool operator==(const StateKey& o) const {
        if (player != o.player || nb != o.nb) return false;
        for (int i = 0; i < nb; ++i) if (boxes[i] != o.boxes[i]) return false;
        return true;
    }
};

struct StateKeyHash {
    size_t operator()(const StateKey& s) const {
        uint64_t h = 14695981039346656037ULL;
        h ^= s.player; h *= 1099511628211ULL;
        for (int i = 0; i < s.nb; ++i) { h ^= s.boxes[i]; h *= 1099511628211ULL; }
        return static_cast<size_t>(h);
    }
};

int compute_h(const HeuristicData& hd, const StateKey& s) {
    int nb = s.nb;
    if (nb == hd.n_goals && nb <= 8) {
        int full = (1 << nb) - 1;
        static thread_local int dp[256];
        for (int m = 0; m <= full; ++m) dp[m] = 1000000;
        dp[0] = 0;
        for (int mask = 0; mask < full; ++mask) {
            int bi = __builtin_popcount(mask);
            int cur = dp[mask];
            if (cur >= 1000000) continue;
            int bc = s.boxes[bi];
            for (int g = 0; g < nb; ++g) {
                if (mask & (1 << g)) continue;
                int d = hd.dist_to_goal[g][bc];
                if (d >= 1000000) continue;
                int nm = mask | (1 << g);
                if (cur + d < dp[nm]) dp[nm] = cur + d;
            }
        }
        return dp[full];
    }
    int sum = 0;
    for (int i = 0; i < nb; ++i) {
        int best = 1000000;
        for (int g = 0; g < hd.n_goals; ++g) best = std::min(best, hd.dist_to_goal[g][s.boxes[i]]);
        if (best >= 1000000) return 1000000;
        sum += best;
    }
    return sum;
}

bool has_2x2_freeze(const Level& lv, const uint8_t* box_map, int bc) {
    if (lv.goal[bc]) return false;
    int x = bc % lv.w, y = bc / lv.w;
    const int ox[4][3] = {{1,0,1},{-1,0,-1},{1,0,1},{-1,0,-1}};
    const int oy[4][3] = {{0,1,1},{0,1,1},{0,-1,-1},{0,-1,-1}};
    for (int q = 0; q < 4; ++q) {
        bool all_solid = true, any_unsolved = !lv.goal[bc];
        for (int k = 0; k < 3; ++k) {
            int nx = x + ox[q][k], ny = y + oy[q][k];
            if (!lv.in_bounds(nx, ny)) continue;
            int nc = lv.idx(nx, ny);
            if (lv.wall[nc]) continue;
            if (box_map[nc]) { if (!lv.goal[nc]) any_unsolved = true; continue; }
            all_solid = false; break;
        }
        if (all_solid && any_unsolved) return true;
    }
    return false;
}

struct AStarResult {
    bool solved = false;
    bool exact_optimal = false;
    int moves = -1;
    int pushes = -1;
    uint64_t expanded = 0;
    uint64_t generated = 0;
    double elapsed_ms = 0.0;
    std::string actions;
};

AStarResult solve_astar(const Level& lv, uint64_t max_nodes, double weight) {
    auto t0 = std::chrono::steady_clock::now();
    AStarResult out;
    if (lv.init_boxes.size() > 12) return out;
    HeuristicData hd = build_heuristic(lv);

    StateKey start{};
    start.player = static_cast<uint16_t>(lv.init_player);
    start.nb = static_cast<uint8_t>(lv.init_boxes.size());
    for (int i = 0; i < start.nb; ++i) start.boxes[i] = static_cast<uint16_t>(lv.init_boxes[i]);

    auto is_goal = [&](const StateKey& s) {
        for (int i = 0; i < s.nb; ++i) if (!lv.goal[s.boxes[i]]) return false;
        return true;
    };
    if (is_goal(start)) {
        out.solved = out.exact_optimal = true;
        out.moves = out.pushes = 0;
        return out;
    }

    struct PQItem {
        double f; int g; uint32_t id;
        bool operator>(const PQItem& o) const {
            if (f != o.f) return f > o.f;
            return g < o.g;
        }
    };

    std::vector<StateKey> states;
    std::vector<int> parent_id;
    std::vector<char> parent_move;
    std::vector<int> g_vals;
    std::unordered_map<StateKey, uint32_t, StateKeyHash> visited;
    visited.reserve(1 << 18);
    std::priority_queue<PQItem, std::vector<PQItem>, std::greater<PQItem>> pq;

    int h0 = compute_h(hd, start);
    if (h0 >= 1000000) return out;
    states.push_back(start);
    parent_id.push_back(-1);
    parent_move.push_back(0);
    g_vals.push_back(0);
    visited[start] = 0;
    pq.push({weight * h0, 0, 0});
    out.generated = 1;

    std::vector<uint8_t> box_map(lv.w * lv.h, 0);

    while (!pq.empty() && out.expanded < max_nodes) {
        PQItem cur = pq.top(); pq.pop();
        if (cur.g > g_vals[cur.id]) continue;
        const StateKey s = states[cur.id];
        if (is_goal(s)) {
            std::string rev;
            for (int id = static_cast<int>(cur.id); parent_id[id] != -1; id = parent_id[id])
                rev.push_back(parent_move[id]);
            std::reverse(rev.begin(), rev.end());
            ReplayResult rr = replay_level(lv, rev);
            out.solved = rr.solved;
            out.exact_optimal = (weight == 1.0 && rr.solved);
            out.moves = rr.moves;
            out.pushes = rr.pushes;
            out.actions = rr.canonical_moves;
            break;
        }
        out.expanded++;
        for (int i = 0; i < s.nb; ++i) box_map[s.boxes[i]] = 1;
        int px = s.player % lv.w, py = s.player / lv.w;

        for (int d = 0; d < 4; ++d) {
            int nx = px + DX[d], ny = py + DY[d];
            if (!lv.in_bounds(nx, ny)) continue;
            int nc = lv.idx(nx, ny);
            if (lv.wall[nc]) continue;
            StateKey ns = s;
            ns.player = static_cast<uint16_t>(nc);
            bool pushed = false;
            if (box_map[nc]) {
                int bx = nx + DX[d], by = ny + DY[d];
                if (!lv.in_bounds(bx, by)) continue;
                int bc = lv.idx(bx, by);
                if (lv.wall[bc] || box_map[bc] || hd.dead_cell[bc]) continue;
                box_map[nc] = 0; box_map[bc] = 1;
                bool frozen = has_2x2_freeze(lv, box_map.data(), bc);
                box_map[bc] = 0; box_map[nc] = 1;
                if (frozen) continue;
                for (int i = 0; i < ns.nb; ++i) {
                    if (ns.boxes[i] == nc) { ns.boxes[i] = static_cast<uint16_t>(bc); break; }
                }
                std::sort(ns.boxes.begin(), ns.boxes.begin() + ns.nb);
                pushed = true;
            }
            int ng = cur.g + 1;
            auto it = visited.find(ns);
            if (it != visited.end() && g_vals[it->second] <= ng) continue;
            int h = compute_h(hd, ns);
            if (h >= 1000000) continue;
            uint32_t nid;
            if (it != visited.end()) {
                nid = it->second;
                g_vals[nid] = ng;
                parent_id[nid] = static_cast<int>(cur.id);
                parent_move[nid] = pushed ? DC_UPPER[d] : DC_LOWER[d];
            } else {
                nid = static_cast<uint32_t>(states.size());
                states.push_back(ns);
                parent_id.push_back(static_cast<int>(cur.id));
                parent_move.push_back(pushed ? DC_UPPER[d] : DC_LOWER[d]);
                g_vals.push_back(ng);
                visited[ns] = nid;
            }
            pq.push({ng + weight * h, ng, nid});
            out.generated++;
        }
        for (int i = 0; i < s.nb; ++i) box_map[s.boxes[i]] = 0;
    }
    auto t1 = std::chrono::steady_clock::now();
    out.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return out;
}

} // namespace

int main(int argc, char** argv) {
    if (argc < 3) {
        std::cerr << "Usage:\n"
                  << "  " << argv[0] << " --replay <map_file> <moves_string>\n"
                  << "  " << argv[0] << " --solve-opt <map_file> [max_nodes] [weight]\n";
        return 2;
    }
    std::string mode = argv[1];
    Level lv = load_level(argv[2]);

    if (mode == "--replay") {
        std::string moves = (argc >= 4) ? argv[3] : "";
        ReplayResult r = replay_level(lv, moves);
        std::cout << "{"
                  << "\"solved\":" << (r.solved ? "true" : "false") << ","
                  << "\"illegal\":" << (r.illegal ? "true" : "false") << ","
                  << "\"illegal_step\":" << r.illegal_step << ","
                  << "\"moves\":" << r.moves << ","
                  << "\"pushes\":" << r.pushes << ","
                  << "\"boxes_on_goal\":" << r.boxes_on_goal << ","
                  << "\"total_boxes\":" << r.total_boxes << ","
                  << "\"width\":" << lv.w << ","
                  << "\"height\":" << lv.h << ","
                  << "\"actions\":\"" << r.canonical_moves << "\""
                  << "}\n";
        return r.solved ? 0 : 1;
    } else if (mode == "--solve-opt") {
        uint64_t max_nodes = (argc >= 4) ? std::stoull(argv[3]) : 3000000ULL;
        double weight = (argc >= 5) ? std::stod(argv[4]) : 1.0;
        AStarResult r = solve_astar(lv, max_nodes, weight);
        std::cout << std::fixed << std::setprecision(3)
                  << "{"
                  << "\"solved\":" << (r.solved ? "true" : "false") << ","
                  << "\"exact_optimal\":" << (r.exact_optimal ? "true" : "false") << ","
                  << "\"moves\":" << r.moves << ","
                  << "\"pushes\":" << r.pushes << ","
                  << "\"expanded\":" << r.expanded << ","
                  << "\"generated\":" << r.generated << ","
                  << "\"elapsed_ms\":" << r.elapsed_ms << ","
                  << "\"weight\":" << weight << ","
                  << "\"actions\":\"" << r.actions << "\""
                  << "}\n";
        return r.solved ? 0 : 1;
    }
    return 2;
}
