#include "GameLogic.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <queue>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

constexpr int kDx[4] = {0, 0, -1, 1};
constexpr int kDy[4] = {-1, 1, 0, 0};
constexpr char kDirChar[4] = {'U', 'D', 'L', 'R'};
constexpr int kInf = 1000000000;
constexpr size_t kMaxBoxes = 16;

uint64_t Fnv1aUpdate(uint64_t h, uint64_t val) {
    for (int i = 0; i < 8; ++i) {
        h ^= (val >> (i * 8)) & 0xFFULL;
        h *= 1099511628211ULL;
    }
    return h;
}

std::string JsonEscape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (char c : s) {
        switch (c) {
            case '\\': out += "\\\\"; break;
            case '"': out += "\\\""; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default: out.push_back(c); break;
        }
    }
    return out;
}

bool LoadLevelRows(const std::string& path, std::vector<std::string>& rows, std::string& err) {
    std::ifstream in(path);
    if (!in.is_open()) {
        err = "Failed to open level file: " + path;
        return false;
    }
    rows.clear();
    std::string line;
    while (std::getline(in, line)) {
        while (!line.empty() && (line.back() == '\r' || line.back() == '\n')) {
            line.pop_back();
        }
        rows.push_back(line);
    }
    while (!rows.empty() && rows.back().empty()) {
        rows.pop_back();
    }
    return true;
}

struct ReplayResult {
    bool valid = true;
    bool solved = false;
    int moves = 0;
    int pushes = 0;
    int invalid_moves = 0;
    int final_px = 0;
    int final_py = 0;
    uint64_t state_digest = 0;
    std::string board;
    std::string error;
};

int DirFromChar(char c) {
    switch (c) {
        case 'U': case 'u': return 0;
        case 'D': case 'd': return 1;
        case 'L': case 'l': return 2;
        case 'R': case 'r': return 3;
        default: return -1;
    }
}

ReplayResult RunReplay(const std::vector<std::string>& rows, const std::string& actions) {
    ReplayResult res;
    game::GameLogic logic;
    std::string err;
    if (!logic.Load(rows, err)) {
        res.valid = false;
        res.error = err;
        return res;
    }

    const int w = logic.GetWidth();
    const int h = logic.GetHeight();
    uint64_t digest = 14695981039346656037ULL;

    auto hashState = [&](int stepIdx) {
        digest = Fnv1aUpdate(digest, static_cast<uint64_t>(stepIdx));
        digest = Fnv1aUpdate(digest, static_cast<uint64_t>(logic.GetMoveCount()));
        digest = Fnv1aUpdate(digest, static_cast<uint64_t>(res.pushes));
        game::Position p = logic.GetPlayerPosition();
        digest = Fnv1aUpdate(digest, static_cast<uint64_t>(p.x));
        digest = Fnv1aUpdate(digest, static_cast<uint64_t>(p.y));
        for (int y = 0; y < h; ++y) {
            for (int x = 0; x < w; ++x) {
                char t = logic.GetRenderTile(x, y);
                digest ^= static_cast<unsigned char>(t);
                digest *= 1099511628211ULL;
            }
        }
    };

    hashState(0);
    for (size_t i = 0; i < actions.size(); ++i) {
        int d = DirFromChar(actions[i]);
        if (d < 0) {
            res.valid = false;
            res.invalid_moves++;
            res.error = std::string("Invalid action char: ") + actions[i];
            break;
        }
        game::Position p = logic.GetPlayerPosition();
        int nx = p.x + kDx[d];
        int ny = p.y + kDy[d];
        bool boxAhead = false;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            char t = logic.GetRenderTile(nx, ny);
            boxAhead = (t == '$' || t == '*');
        }
        bool ok = logic.Move(kDx[d], kDy[d]);
        if (!ok) {
            res.invalid_moves++;
            res.valid = false;
            res.error = "Illegal move at index " + std::to_string(i);
            break;
        }
        if (boxAhead) {
            res.pushes++;
        }
        hashState(static_cast<int>(i + 1));
    }

    res.moves = logic.GetMoveCount();
    res.solved = logic.IsComplete();
    game::Position fp = logic.GetPlayerPosition();
    res.final_px = fp.x;
    res.final_py = fp.y;
    res.state_digest = digest;

    std::string board;
    for (int y = 0; y < h; ++y) {
        for (int x = 0; x < w; ++x) {
            board.push_back(logic.GetRenderTile(x, y));
        }
        if (y + 1 < h) board.push_back('\n');
    }
    res.board = board;
    return res;
}

struct CompactState {
    uint16_t player = 0;
    uint8_t nboxes = 0;
    std::array<uint16_t, kMaxBoxes> boxes{};

    bool operator==(const CompactState& o) const {
        if (player != o.player || nboxes != o.nboxes) return false;
        for (uint8_t i = 0; i < nboxes; ++i) {
            if (boxes[i] != o.boxes[i]) return false;
        }
        return true;
    }
};

struct CompactStateHash {
    size_t operator()(const CompactState& s) const noexcept {
        uint64_t h = 14695981039346656037ULL;
        auto mix = [&](uint64_t v) {
            h ^= v;
            h *= 1099511628211ULL;
        };
        mix(s.player);
        mix(s.nboxes);
        for (uint8_t i = 0; i < s.nboxes; ++i) {
            mix(s.boxes[i]);
        }
        return static_cast<size_t>(h);
    }
};

struct BoardModel {
    int w = 0;
    int h = 0;
    int num_cells = 0;
    std::vector<uint8_t> wall;
    std::vector<uint8_t> is_target;
    std::vector<int> targets;
    std::vector<uint8_t> dead_square;
    std::vector<std::vector<int>> pull_dist; // [target_idx][cell]
    std::vector<int> min_pull_dist;          // [cell]
    std::vector<int> walk_dist;              // flattened [cell_a * num_cells + cell_b] (ignoring boxes)
    int start_player = 0;
    CompactState start_state;

    int Idx(int x, int y) const { return y * w + x; }
    bool InBounds(int x, int y) const { return x >= 0 && x < w && y >= 0 && y < h; }
    bool IsWallXY(int x, int y) const { return !InBounds(x, y) || wall[Idx(x, y)]; }

    bool InitFromGameLogic(const std::vector<std::string>& rows, std::string& err) {
        game::GameLogic logic;
        if (!logic.Load(rows, err)) return false;
        w = logic.GetWidth();
        h = logic.GetHeight();
        num_cells = w * h;
        wall.assign(num_cells, 0);
        is_target.assign(num_cells, 0);
        targets.clear();

        game::Position sp = logic.GetPlayerPosition();
        start_player = Idx(sp.x, sp.y);
        start_state.player = static_cast<uint16_t>(start_player);
        start_state.nboxes = 0;

        for (int y = 0; y < h; ++y) {
            for (int x = 0; x < w; ++x) {
                char c = logic.GetRenderTile(x, y);
                int id = Idx(x, y);
                if (c == '#') wall[id] = 1;
                if (c == '.' || c == '+' || c == '*') {
                    is_target[id] = 1;
                    targets.push_back(id);
                }
                if (c == '$' || c == '*') {
                    if (start_state.nboxes >= kMaxBoxes) {
                        err = "Too many boxes (max 16)";
                        return false;
                    }
                    start_state.boxes[start_state.nboxes++] = static_cast<uint16_t>(id);
                }
            }
        }
        std::sort(start_state.boxes.begin(), start_state.boxes.begin() + start_state.nboxes);

        // Exact reverse-pull BFS from each target for admissible push lower bounds & dead squares
        pull_dist.assign(targets.size(), std::vector<int>(num_cells, kInf));
        min_pull_dist.assign(num_cells, kInf);
        dead_square.assign(num_cells, 1);

        for (size_t ti = 0; ti < targets.size(); ++ti) {
            int tcell = targets[ti];
            std::queue<int> q;
            pull_dist[ti][tcell] = 0;
            q.push(tcell);
            while (!q.empty()) {
                int cur = q.front();
                q.pop();
                int cx = cur % w;
                int cy = cur / w;
                int cd = pull_dist[ti][cur];
                for (int d = 0; d < 4; ++d) {
                    int nbx = cx - kDx[d];
                    int nby = cy - kDy[d];
                    int ppx = cx - 2 * kDx[d];
                    int ppy = cy - 2 * kDy[d];
                    if (IsWallXY(nbx, nby) || IsWallXY(ppx, ppy)) continue;
                    int nb = Idx(nbx, nby);
                    if (pull_dist[ti][nb] > cd + 1) {
                        pull_dist[ti][nb] = cd + 1;
                        q.push(nb);
                    }
                }
            }
            for (int c = 0; c < num_cells; ++c) {
                if (pull_dist[ti][c] < min_pull_dist[c]) min_pull_dist[c] = pull_dist[ti][c];
                if (pull_dist[ti][c] < kInf) dead_square[c] = 0;
            }
        }

        // All-pairs shortest walk distance on static walls (lower bound ignoring boxes)
        walk_dist.assign(num_cells * num_cells, kInf);
        for (int s = 0; s < num_cells; ++s) {
            if (wall[s]) continue;
            std::queue<int> q;
            walk_dist[s * num_cells + s] = 0;
            q.push(s);
            while (!q.empty()) {
                int cur = q.front();
                q.pop();
                int cx = cur % w, cy = cur / w;
                int cd = walk_dist[s * num_cells + cur];
                for (int d = 0; d < 4; ++d) {
                    int nx = cx + kDx[d], ny = cy + kDy[d];
                    if (IsWallXY(nx, ny)) continue;
                    int nc = Idx(nx, ny);
                    if (walk_dist[s * num_cells + nc] > cd + 1) {
                        walk_dist[s * num_cells + nc] = cd + 1;
                        q.push(nc);
                    }
                }
            }
        }
        return true;
    }

    int HeuristicMatching(const CompactState& s) const {
        const int k = static_cast<int>(s.nboxes);
        if (k == 0) return 0;
        if (k <= 12) {
            const int full = 1 << k;
            std::vector<int> dp(full, kInf);
            dp[0] = 0;
            for (int mask = 0; mask < full; ++mask) {
                if (dp[mask] >= kInf) continue;
                int bi = __builtin_popcount(mask);
                if (bi >= k) continue;
                int bcell = s.boxes[bi];
                for (int ti = 0; ti < k; ++ti) {
                    if (mask & (1 << ti)) continue;
                    int d = pull_dist[ti][bcell];
                    if (d >= kInf) continue;
                    int nmask = mask | (1 << ti);
                    if (dp[mask] + d < dp[nmask]) dp[nmask] = dp[mask] + d;
                }
            }
            return dp[full - 1];
        }
        int sum = 0;
        for (uint8_t i = 0; i < s.nboxes; ++i) {
            if (min_pull_dist[s.boxes[i]] >= kInf) return kInf;
            sum += min_pull_dist[s.boxes[i]];
        }
        return sum;
    }

    // Strictly admissible lower bound on pure walks needed before next push.
    int MinWalkToAnyPushPos(const CompactState& s) const {
        int best = kInf;
        const int p = s.player;
        const int row_off = p * num_cells;
        for (uint8_t i = 0; i < s.nboxes; ++i) {
            int bc = s.boxes[i];
            int bx = bc % w, by = bc / w;
            for (int d = 0; d < 4; ++d) {
                int fx = bx - kDx[d], fy = by - kDy[d];
                int tx = bx + kDx[d], ty = by + kDy[d];
                if (IsWallXY(fx, fy) || IsWallXY(tx, ty)) continue;
                int tc = Idx(tx, ty);
                if (dead_square[tc]) continue;
                int fc = Idx(fx, fy);
                int wd = walk_dist[row_off + fc];
                if (wd < best) best = wd;
            }
        }
        return best;
    }

    bool IsSolved(const CompactState& s) const {
        for (uint8_t i = 0; i < s.nboxes; ++i) {
            if (!is_target[s.boxes[i]]) return false;
        }
        return true;
    }

    bool HasBox(const CompactState& s, int cell) const {
        for (uint8_t i = 0; i < s.nboxes; ++i) {
            if (s.boxes[i] == cell) return true;
        }
        return false;
    }

    bool Has2x2FreezeDeadlock(const CompactState& s, int moved_box_cell) const {
        auto blocked = [&](int x, int y) {
            if (IsWallXY(x, y)) return true;
            return HasBox(s, Idx(x, y));
        };
        int mx = moved_box_cell % w;
        int my = moved_box_cell / w;
        for (int dy = -1; dy <= 0; ++dy) {
            for (int dx = -1; dx <= 0; ++dx) {
                int x0 = mx + dx;
                int y0 = my + dy;
                if (blocked(x0, y0) && blocked(x0 + 1, y0) &&
                    blocked(x0, y0 + 1) && blocked(x0 + 1, y0 + 1)) {
                    for (int cy = y0; cy <= y0 + 1; ++cy) {
                        for (int cx = x0; cx <= x0 + 1; ++cx) {
                            if (InBounds(cx, cy)) {
                                int cid = Idx(cx, cy);
                                if (HasBox(s, cid) && !is_target[cid]) return true;
                            }
                        }
                    }
                }
            }
        }
        return false;
    }
};

struct SolveResult {
    bool solved = false;
    bool proved_optimal = false;
    std::string actions;
    int optimal_moves = -1;
    int optimal_pushes = -1;
    int initial_h_pushes = 0;
    int initial_h_moves = 0;
    int max_f_popped = 0;
    int open_remaining = 0;
    int expansions = 0;
    double elapsed_ms = 0.0;
    std::string stop_reason = "not_found";
};

// Exact lexicographic (moves, pushes)-optimal A* in move space.
// Proves global move-optimality AND minimum pushes among all minimum-move solutions.
SolveResult SolveExactOptMoves(const BoardModel& bm, int max_expansions) {
    auto t0 = std::chrono::steady_clock::now();
    SolveResult sr;

    struct Node {
        CompactState st;
        int parent;
        int dir;
        int g_moves;
        int g_pushes;
    };
    struct PQItem {
        int f_moves;
        int f_pushes;
        int h_moves;
        int g_moves;
        int id;
        bool operator>(const PQItem& o) const {
            if (f_moves != o.f_moves) return f_moves > o.f_moves;
            if (f_pushes != o.f_pushes) return f_pushes > o.f_pushes;
            if (h_moves != o.h_moves) return h_moves > o.h_moves;
            return id > o.id;
        }
    };

    std::vector<Node> nodes;
    nodes.reserve(200000);
    std::unordered_map<CompactState, std::pair<int, int>, CompactStateHash> best_mp;
    std::priority_queue<PQItem, std::vector<PQItem>, std::greater<PQItem>> pq;

    int hp0 = bm.HeuristicMatching(bm.start_state);
    int hw0 = bm.IsSolved(bm.start_state) ? 0 : bm.MinWalkToAnyPushPos(bm.start_state);
    int hm0 = (hp0 >= kInf || hw0 >= kInf) ? kInf : (hp0 + hw0);
    sr.initial_h_pushes = hp0;
    sr.initial_h_moves = hm0;

    nodes.push_back({bm.start_state, -1, -1, 0, 0});
    best_mp[bm.start_state] = {0, 0};
    pq.push({hm0, hp0, hm0, 0, 0});

    int best_goal_id = -1;
    int best_goal_moves = kInf;
    int best_goal_pushes = kInf;

    while (!pq.empty()) {
        PQItem top = pq.top();
        // Once minimum possible f_moves strictly exceeds best found goal moves,
        // global optimality on (moves, pushes) is mathematically proved.
        if (best_goal_id >= 0 && top.f_moves > best_goal_moves) {
            sr.proved_optimal = true;
            sr.stop_reason = "proved_optimal_moves_pushes";
            break;
        }
        pq.pop();
        if (top.f_moves > sr.max_f_popped) sr.max_f_popped = top.f_moves;

        const Node& cur = nodes[top.id];
        auto it_b = best_mp.find(cur.st);
        if (it_b != best_mp.end() && std::make_pair(cur.g_moves, cur.g_pushes) > it_b->second) {
            continue;
        }

        if (bm.IsSolved(cur.st)) {
            if (std::make_pair(cur.g_moves, cur.g_pushes) < std::make_pair(best_goal_moves, best_goal_pushes)) {
                best_goal_id = top.id;
                best_goal_moves = cur.g_moves;
                best_goal_pushes = cur.g_pushes;
            }
            continue;
        }

        if (++sr.expansions >= max_expansions) {
            sr.stop_reason = best_goal_id >= 0 ? "max_expansions_with_incumbent" : "max_expansions";
            break;
        }

        const int px = cur.st.player % bm.w;
        const int py = cur.st.player / bm.w;
        const CompactState cur_st = cur.st;
        const int cur_gm = cur.g_moves;
        const int cur_gp = cur.g_pushes;

        for (int d = 0; d < 4; ++d) {
            int nx = px + kDx[d];
            int ny = py + kDy[d];
            if (bm.IsWallXY(nx, ny)) continue;
            int ncell = bm.Idx(nx, ny);

            int bidx = -1;
            for (uint8_t i = 0; i < cur_st.nboxes; ++i) {
                if (cur_st.boxes[i] == ncell) { bidx = static_cast<int>(i); break; }
            }

            CompactState next_st = cur_st;
            next_st.player = static_cast<uint16_t>(ncell);
            int ngp = cur_gp;
            if (bidx >= 0) {
                int ptx = nx + kDx[d];
                int pty = ny + kDy[d];
                if (bm.IsWallXY(ptx, pty)) continue;
                int ptcell = bm.Idx(ptx, pty);
                if (bm.HasBox(cur_st, ptcell) || bm.dead_square[ptcell]) continue;
                next_st.boxes[bidx] = static_cast<uint16_t>(ptcell);
                std::sort(next_st.boxes.begin(), next_st.boxes.begin() + next_st.nboxes);
                if (bm.Has2x2FreezeDeadlock(next_st, ptcell)) continue;
                ngp++;
            }

            int ngm = cur_gm + 1;
            auto it_n = best_mp.find(next_st);
            if (it_n != best_mp.end() && std::make_pair(ngm, ngp) >= it_n->second) continue;

            int nhp = 0;
            int nhm = 0;
            if (!bm.IsSolved(next_st)) {
                nhp = bm.HeuristicMatching(next_st);
                if (nhp >= kInf) continue;
                int nhw = bm.MinWalkToAnyPushPos(next_st);
                if (nhw >= kInf) continue;
                nhm = nhp + nhw;
            }
            if (best_goal_id >= 0 && ngm + nhm > best_goal_moves) continue;

            best_mp[next_st] = {ngm, ngp};
            int nid = static_cast<int>(nodes.size());
            nodes.push_back({next_st, top.id, d, ngm, ngp});
            pq.push({ngm + nhm, ngp + nhp, nhm, ngm, nid});
        }
    }

    if (pq.empty() && best_goal_id >= 0) {
        sr.proved_optimal = true;
        sr.stop_reason = "proved_optimal_exhausted";
    }
    sr.open_remaining = static_cast<int>(pq.size());

    if (best_goal_id >= 0) {
        std::string path;
        for (int id = best_goal_id; nodes[id].parent >= 0; id = nodes[id].parent) {
            path.push_back(kDirChar[nodes[id].dir]);
        }
        std::reverse(path.begin(), path.end());
        sr.solved = true;
        sr.actions = path;
        sr.optimal_moves = best_goal_moves;
        sr.optimal_pushes = best_goal_pushes;
    }

    auto t1 = std::chrono::steady_clock::now();
    sr.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return sr;
}

// Exact lexicographic (pushes, moves)-optimal A* in exact (player, boxes) state space.
// Proves global push-optimality AND minimum moves among all minimum-push solutions.
SolveResult SolveExactOptPushes(const BoardModel& bm, int max_expansions) {
    auto t0 = std::chrono::steady_clock::now();
    SolveResult sr;

    struct Node {
        CompactState st;
        int parent;
        int dir;
        int g_pushes;
        int g_moves;
    };
    struct PQItem {
        int f_pushes;
        int f_moves;
        int h_pushes;
        int g_moves;
        int id;
        bool operator>(const PQItem& o) const {
            if (f_pushes != o.f_pushes) return f_pushes > o.f_pushes;
            if (f_moves != o.f_moves) return f_moves > o.f_moves;
            if (h_pushes != o.h_pushes) return h_pushes > o.h_pushes;
            return id > o.id;
        }
    };

    std::vector<Node> nodes;
    nodes.reserve(200000);
    std::unordered_map<CompactState, std::pair<int, int>, CompactStateHash> best_pm;
    std::priority_queue<PQItem, std::vector<PQItem>, std::greater<PQItem>> pq;

    int hp0 = bm.HeuristicMatching(bm.start_state);
    int hw0 = bm.IsSolved(bm.start_state) ? 0 : bm.MinWalkToAnyPushPos(bm.start_state);
    int hm0 = (hp0 >= kInf || hw0 >= kInf) ? kInf : (hp0 + hw0);
    sr.initial_h_pushes = hp0;
    sr.initial_h_moves = hm0;

    nodes.push_back({bm.start_state, -1, -1, 0, 0});
    best_pm[bm.start_state] = {0, 0};
    pq.push({hp0, hm0, hp0, 0, 0});

    int best_goal_id = -1;
    int best_goal_pushes = kInf;
    int best_goal_moves = kInf;

    while (!pq.empty()) {
        PQItem top = pq.top();
        if (best_goal_id >= 0 && top.f_pushes > best_goal_pushes) {
            sr.proved_optimal = true;
            sr.stop_reason = "proved_optimal_pushes_moves";
            break;
        }
        if (best_goal_id >= 0 && top.f_pushes == best_goal_pushes && top.f_moves >= best_goal_moves) {
            sr.proved_optimal = true;
            sr.stop_reason = "proved_optimal_pushes_moves";
            break;
        }
        pq.pop();
        if (top.f_pushes > sr.max_f_popped) sr.max_f_popped = top.f_pushes;

        const Node& cur = nodes[top.id];
        auto it_b = best_pm.find(cur.st);
        if (it_b != best_pm.end() && std::make_pair(cur.g_pushes, cur.g_moves) > it_b->second) {
            continue;
        }

        if (bm.IsSolved(cur.st)) {
            if (std::make_pair(cur.g_pushes, cur.g_moves) < std::make_pair(best_goal_pushes, best_goal_moves)) {
                best_goal_id = top.id;
                best_goal_pushes = cur.g_pushes;
                best_goal_moves = cur.g_moves;
            }
            continue;
        }

        if (++sr.expansions >= max_expansions) {
            sr.stop_reason = best_goal_id >= 0 ? "max_expansions_with_incumbent" : "max_expansions";
            break;
        }

        const int px = cur.st.player % bm.w;
        const int py = cur.st.player / bm.w;
        const CompactState cur_st = cur.st;
        const int cur_gp = cur.g_pushes;
        const int cur_gm = cur.g_moves;

        for (int d = 0; d < 4; ++d) {
            int nx = px + kDx[d];
            int ny = py + kDy[d];
            if (bm.IsWallXY(nx, ny)) continue;
            int ncell = bm.Idx(nx, ny);

            int bidx = -1;
            for (uint8_t i = 0; i < cur_st.nboxes; ++i) {
                if (cur_st.boxes[i] == ncell) { bidx = static_cast<int>(i); break; }
            }

            CompactState next_st = cur_st;
            next_st.player = static_cast<uint16_t>(ncell);
            int ngp = cur_gp;
            if (bidx >= 0) {
                int ptx = nx + kDx[d];
                int pty = ny + kDy[d];
                if (bm.IsWallXY(ptx, pty)) continue;
                int ptcell = bm.Idx(ptx, pty);
                if (bm.HasBox(cur_st, ptcell) || bm.dead_square[ptcell]) continue;
                next_st.boxes[bidx] = static_cast<uint16_t>(ptcell);
                std::sort(next_st.boxes.begin(), next_st.boxes.begin() + next_st.nboxes);
                if (bm.Has2x2FreezeDeadlock(next_st, ptcell)) continue;
                ngp++;
            }

            int ngm = cur_gm + 1;
            auto it_n = best_pm.find(next_st);
            if (it_n != best_pm.end() && std::make_pair(ngp, ngm) >= it_n->second) continue;

            int nhp = 0;
            int nhm = 0;
            if (!bm.IsSolved(next_st)) {
                nhp = bm.HeuristicMatching(next_st);
                if (nhp >= kInf) continue;
                int nhw = bm.MinWalkToAnyPushPos(next_st);
                if (nhw >= kInf) continue;
                nhm = nhp + nhw;
            }
            if (best_goal_id >= 0 && ngp + nhp > best_goal_pushes) continue;
            if (best_goal_id >= 0 && ngp + nhp == best_goal_pushes && ngm + nhm >= best_goal_moves) continue;

            best_pm[next_st] = {ngp, ngm};
            int nid = static_cast<int>(nodes.size());
            nodes.push_back({next_st, top.id, d, ngp, ngm});
            pq.push({ngp + nhp, ngm + nhm, nhp, ngm, nid});
        }
    }

    if (pq.empty() && best_goal_id >= 0) {
        sr.proved_optimal = true;
        sr.stop_reason = "proved_optimal_exhausted";
    }
    sr.open_remaining = static_cast<int>(pq.size());

    if (best_goal_id >= 0) {
        std::string path;
        for (int id = best_goal_id; nodes[id].parent >= 0; id = nodes[id].parent) {
            path.push_back(kDirChar[nodes[id].dir]);
        }
        std::reverse(path.begin(), path.end());
        sr.solved = true;
        sr.actions = path;
        sr.optimal_moves = best_goal_moves;
        sr.optimal_pushes = best_goal_pushes;
    }

    auto t1 = std::chrono::steady_clock::now();
    sr.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return sr;
}

} // namespace

int main(int argc, char** argv) {
    std::string mode = "solve";
    std::string level_path;
    std::string solver = "tas_v2_opt_moves";
    std::string actions_arg;
    int max_expansions = 2000000;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (a == "--level" && i + 1 < argc) level_path = argv[++i];
        else if (a == "--solver" && i + 1 < argc) solver = argv[++i];
        else if (a == "--actions" && i + 1 < argc) actions_arg = argv[++i];
        else if (a == "--max-expansions" && i + 1 < argc) max_expansions = std::stoi(argv[++i]);
        else {
            std::cerr << "Unknown arg: " << a << "\n";
            return 2;
        }
    }

    if (level_path.empty()) {
        std::cerr << "Missing --level\n";
        return 2;
    }

    std::vector<std::string> rows;
    std::string err;
    if (!LoadLevelRows(level_path, rows, err)) {
        std::cerr << err << "\n";
        return 1;
    }

    if (mode == "replay") {
        ReplayResult rr = RunReplay(rows, actions_arg);
        std::cout << "{\n"
                  << "  \"valid\": " << (rr.valid ? "true" : "false") << ",\n"
                  << "  \"solved\": " << (rr.solved ? "true" : "false") << ",\n"
                  << "  \"moves\": " << rr.moves << ",\n"
                  << "  \"pushes\": " << rr.pushes << ",\n"
                  << "  \"invalid_moves\": " << rr.invalid_moves << ",\n"
                  << "  \"final_player_x\": " << rr.final_px << ",\n"
                  << "  \"final_player_y\": " << rr.final_py << ",\n"
                  << "  \"state_digest_u64\": \"" << rr.state_digest << "\",\n"
                  << "  \"actions\": \"" << JsonEscape(actions_arg) << "\",\n"
                  << "  \"final_board\": \"" << JsonEscape(rr.board) << "\",\n"
                  << "  \"error\": \"" << JsonEscape(rr.error) << "\"\n"
                  << "}\n";
        return rr.valid ? 0 : 1;
    }

    BoardModel bm;
    if (!bm.InitFromGameLogic(rows, err)) {
        std::cerr << err << "\n";
        return 1;
    }

    SolveResult sr;
    if (solver == "tas_v2_opt_moves") {
        sr = SolveExactOptMoves(bm, max_expansions);
    } else if (solver == "tas_v2_opt_pushes") {
        sr = SolveExactOptPushes(bm, max_expansions);
    } else {
        std::cerr << "Unknown solver: " << solver << "\n";
        return 2;
    }

    ReplayResult rr = RunReplay(rows, sr.actions);
    std::cout << "{\n"
              << "  \"solver\": \"" << JsonEscape(solver) << "\",\n"
              << "  \"solved\": " << (sr.solved && rr.solved ? "true" : "false") << ",\n"
              << "  \"proved_optimal\": " << (sr.proved_optimal ? "true" : "false") << ",\n"
              << "  \"stop_reason\": \"" << JsonEscape(sr.stop_reason) << "\",\n"
              << "  \"initial_h_pushes\": " << sr.initial_h_pushes << ",\n"
              << "  \"initial_h_moves\": " << sr.initial_h_moves << ",\n"
              << "  \"max_f_popped\": " << sr.max_f_popped << ",\n"
              << "  \"open_remaining\": " << sr.open_remaining << ",\n"
              << "  \"expansions\": " << sr.expansions << ",\n"
              << "  \"elapsed_ms\": " << sr.elapsed_ms << ",\n"
              << "  \"width\": " << bm.w << ",\n"
              << "  \"height\": " << bm.h << ",\n"
              << "  \"boxes\": " << static_cast<int>(bm.start_state.nboxes) << ",\n"
              << "  \"moves\": " << rr.moves << ",\n"
              << "  \"pushes\": " << rr.pushes << ",\n"
              << "  \"valid\": " << (rr.valid ? "true" : "false") << ",\n"
              << "  \"invalid_moves\": " << rr.invalid_moves << ",\n"
              << "  \"final_player_x\": " << rr.final_px << ",\n"
              << "  \"final_player_y\": " << rr.final_py << ",\n"
              << "  \"state_digest_u64\": \"" << rr.state_digest << "\",\n"
              << "  \"actions\": \"" << JsonEscape(sr.actions) << "\",\n"
              << "  \"final_board\": \"" << JsonEscape(rr.board) << "\"\n"
              << "}\n";
    return 0;
}
