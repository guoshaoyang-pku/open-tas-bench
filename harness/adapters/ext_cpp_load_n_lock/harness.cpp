#include "GameLogic.h"

#include <algorithm>
#include <chrono>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <limits>
#include <queue>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace {

constexpr int kDx[4] = {0, 0, -1, 1};
constexpr int kDy[4] = {-1, 1, 0, 0};
constexpr char kDirChar[4] = {'U', 'D', 'L', 'R'};
constexpr int kInf = 1000000000;

uint64_t Fnv1aUpdate(uint64_t h, uint64_t val) {
    for (int i = 0; i < 8; ++i) {
        h ^= (val >> (i * 8)) & 0xFFULL;
        h *= 1099511628211ULL;
    }
    return h;
}

uint64_t Fnv1aStr(uint64_t h, const std::string& s) {
    for (unsigned char c : s) {
        h ^= static_cast<uint64_t>(c);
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

struct BoardModel {
    int w = 0;
    int h = 0;
    int num_cells = 0;
    std::vector<uint8_t> wall;
    std::vector<uint8_t> is_target;
    std::vector<int> targets;
    std::vector<uint8_t> dead_square;
    std::vector<uint8_t> corner_dead;
    std::vector<std::vector<int>> pull_dist; // [target_idx][cell]
    std::vector<int> min_pull_dist;          // [cell]
    int start_player = 0;
    std::vector<uint16_t> start_boxes;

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
        start_boxes.clear();

        game::Position sp = logic.GetPlayerPosition();
        start_player = Idx(sp.x, sp.y);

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
                    start_boxes.push_back(static_cast<uint16_t>(id));
                }
            }
        }
        std::sort(start_boxes.begin(), start_boxes.end());

        // Simple corner deadlock (used by baseline_greedy)
        corner_dead.assign(num_cells, 0);
        for (int y = 0; y < h; ++y) {
            for (int x = 0; x < w; ++x) {
                int id = Idx(x, y);
                if (wall[id] || is_target[id]) continue;
                bool up = IsWallXY(x, y - 1);
                bool dn = IsWallXY(x, y + 1);
                bool lf = IsWallXY(x - 1, y);
                bool rt = IsWallXY(x + 1, y);
                if ((up || dn) && (lf || rt)) {
                    corner_dead[id] = 1;
                }
            }
        }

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
                if (pull_dist[ti][c] < min_pull_dist[c]) {
                    min_pull_dist[c] = pull_dist[ti][c];
                }
                if (pull_dist[ti][c] < kInf) {
                    dead_square[c] = 0;
                }
            }
        }
        return true;
    }

    int HeuristicMatching(const std::vector<uint16_t>& boxes) const {
        const int k = static_cast<int>(boxes.size());
        if (k == 0) return 0;
        if (k <= 12) {
            // Exact min-cost perfect matching via bitmask DP (strictly admissible)
            const int full = 1 << k;
            std::vector<int> dp(full, kInf);
            dp[0] = 0;
            for (int mask = 0; mask < full; ++mask) {
                if (dp[mask] >= kInf) continue;
                int bi = __builtin_popcount(mask);
                if (bi >= k) continue;
                int bcell = boxes[bi];
                for (int ti = 0; ti < k; ++ti) {
                    if (mask & (1 << ti)) continue;
                    int d = pull_dist[ti][bcell];
                    if (d >= kInf) continue;
                    int nmask = mask | (1 << ti);
                    if (dp[mask] + d < dp[nmask]) {
                        dp[nmask] = dp[mask] + d;
                    }
                }
            }
            return dp[full - 1];
        }
        int sum = 0;
        for (uint16_t b : boxes) {
            if (min_pull_dist[b] >= kInf) return kInf;
            sum += min_pull_dist[b];
        }
        return sum;
    }

    int HeuristicManhattanSum(const std::vector<uint16_t>& boxes) const {
        int sum = 0;
        for (uint16_t b : boxes) {
            int bx = b % w, by = b / w;
            int best = kInf;
            for (int t : targets) {
                int tx = t % w, ty = t / w;
                int md = std::abs(bx - tx) + std::abs(by - ty);
                if (md < best) best = md;
            }
            sum += best;
        }
        return sum;
    }

    bool IsSolved(const std::vector<uint16_t>& boxes) const {
        for (uint16_t b : boxes) {
            if (!is_target[b]) return false;
        }
        return true;
    }

    bool Has2x2FreezeDeadlock(const std::vector<uint16_t>& boxes, int moved_box_cell) const {
        std::vector<uint8_t> has_box(num_cells, 0);
        for (uint16_t b : boxes) has_box[b] = 1;
        auto blocked = [&](int x, int y) {
            if (IsWallXY(x, y)) return true;
            return has_box[Idx(x, y)] != 0;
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
                                if (has_box[cid] && !is_target[cid]) return true;
                            }
                        }
                    }
                }
            }
        }
        return false;
    }
};

std::string EncodeKey(int player, const std::vector<uint16_t>& boxes) {
    std::string key;
    key.resize((boxes.size() + 1) * 2);
    uint16_t p = static_cast<uint16_t>(player);
    key[0] = static_cast<char>(p & 0xFF);
    key[1] = static_cast<char>((p >> 8) & 0xFF);
    for (size_t i = 0; i < boxes.size(); ++i) {
        key[2 + i * 2] = static_cast<char>(boxes[i] & 0xFF);
        key[3 + i * 2] = static_cast<char>((boxes[i] >> 8) & 0xFF);
    }
    return key;
}

struct SolveResult {
    bool solved = false;
    std::string actions;
    int expansions = 0;
    double elapsed_ms = 0.0;
    std::string stop_reason = "not_found";
};

SolveResult SolveMoveSpace(const BoardModel& bm, bool greedy, int max_expansions) {
    auto t0 = std::chrono::steady_clock::now();
    SolveResult sr;

    struct Node {
        int player;
        std::vector<uint16_t> boxes;
        int parent;
        int dir;
        int g;
    };
    struct PQItem {
        int f;
        int h;
        int g;
        int id;
        bool operator>(const PQItem& o) const {
            if (f != o.f) return f > o.f;
            if (h != o.h) return h > o.h;
            if (g != o.g) return g > o.g;
            return id > o.id;
        }
    };

    std::vector<Node> nodes;
    nodes.reserve(100000);
    std::unordered_map<std::string, int> best_g;
    std::priority_queue<PQItem, std::vector<PQItem>, std::greater<PQItem>> pq;

    int h0 = greedy ? bm.HeuristicManhattanSum(bm.start_boxes) : bm.HeuristicMatching(bm.start_boxes);
    nodes.push_back({bm.start_player, bm.start_boxes, -1, -1, 0});
    best_g[EncodeKey(bm.start_player, bm.start_boxes)] = 0;
    pq.push({greedy ? h0 : h0, h0, 0, 0});

    while (!pq.empty()) {
        PQItem top = pq.top();
        pq.pop();
        const int cur_id = top.id;
        const int cur_g = top.g;

        std::string cur_key = EncodeKey(nodes[cur_id].player, nodes[cur_id].boxes);
        auto it_g = best_g.find(cur_key);
        if (it_g != best_g.end() && cur_g > it_g->second) continue;

        if (bm.IsSolved(nodes[cur_id].boxes)) {
            std::string path;
            for (int id = cur_id; nodes[id].parent >= 0; id = nodes[id].parent) {
                path.push_back(kDirChar[nodes[id].dir]);
            }
            std::reverse(path.begin(), path.end());
            sr.solved = true;
            sr.actions = path;
            sr.stop_reason = "solved";
            break;
        }

        if (++sr.expansions >= max_expansions) {
            sr.stop_reason = "max_expansions";
            break;
        }

        const int px = nodes[cur_id].player % bm.w;
        const int py = nodes[cur_id].player / bm.w;
        const std::vector<uint16_t> cur_boxes = nodes[cur_id].boxes;

        for (int d = 0; d < 4; ++d) {
            int nx = px + kDx[d];
            int ny = py + kDy[d];
            if (bm.IsWallXY(nx, ny)) continue;
            int ncell = bm.Idx(nx, ny);

            int bidx = -1;
            for (size_t i = 0; i < cur_boxes.size(); ++i) {
                if (cur_boxes[i] == ncell) {
                    bidx = static_cast<int>(i);
                    break;
                }
            }

            std::vector<uint16_t> next_boxes = cur_boxes;
            if (bidx >= 0) {
                int ptx = nx + kDx[d];
                int pty = ny + kDy[d];
                if (bm.IsWallXY(ptx, pty)) continue;
                int ptcell = bm.Idx(ptx, pty);
                bool occ = false;
                for (uint16_t b : cur_boxes) {
                    if (b == ptcell) { occ = true; break; }
                }
                if (occ) continue;

                if (greedy) {
                    if (bm.corner_dead[ptcell]) continue;
                } else {
                    if (bm.dead_square[ptcell]) continue;
                }

                next_boxes[bidx] = static_cast<uint16_t>(ptcell);
                std::sort(next_boxes.begin(), next_boxes.end());

                if (!greedy && bm.Has2x2FreezeDeadlock(next_boxes, ptcell)) continue;
            }

            int ng = cur_g + 1;
            std::string nkey = EncodeKey(ncell, next_boxes);
            auto it_n = best_g.find(nkey);
            if (it_n != best_g.end() && ng >= it_n->second) continue;
            if (greedy && it_n != best_g.end()) continue;

            int nh = greedy ? bm.HeuristicManhattanSum(next_boxes) : bm.HeuristicMatching(next_boxes);
            if (nh >= kInf) continue;

            best_g[nkey] = ng;
            int nid = static_cast<int>(nodes.size());
            nodes.push_back({ncell, std::move(next_boxes), cur_id, d, ng});
            pq.push({greedy ? nh : (ng + nh), nh, ng, nid});
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    sr.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return sr;
}

SolveResult SolvePushSpaceOptimal(const BoardModel& bm, int max_expansions) {
    auto t0 = std::chrono::steady_clock::now();
    SolveResult sr;

    struct Node {
        int player;
        std::vector<uint16_t> boxes;
        int parent;
        std::string segment;
        int pushes;
        int moves;
    };
    struct PQItem {
        int f_pushes;
        int h_pushes;
        int g_moves;
        int id;
        bool operator>(const PQItem& o) const {
            if (f_pushes != o.f_pushes) return f_pushes > o.f_pushes;
            if (g_moves != o.g_moves) return g_moves > o.g_moves;
            if (h_pushes != o.h_pushes) return h_pushes > o.h_pushes;
            return id > o.id;
        }
    };

    auto computeReach = [&](int start_p, const std::vector<uint16_t>& boxes,
                            std::vector<int>& dist, std::vector<int>& prev_cell, std::vector<int>& prev_dir,
                            int& min_cell) {
        std::vector<uint8_t> has_box(bm.num_cells, 0);
        for (uint16_t b : boxes) has_box[b] = 1;
        dist.assign(bm.num_cells, -1);
        prev_cell.assign(bm.num_cells, -1);
        prev_dir.assign(bm.num_cells, -1);
        std::queue<int> q;
        dist[start_p] = 0;
        q.push(start_p);
        min_cell = start_p;
        while (!q.empty()) {
            int c = q.front();
            q.pop();
            if (c < min_cell) min_cell = c;
            int cx = c % bm.w, cy = c / bm.w;
            for (int d = 0; d < 4; ++d) {
                int nx = cx + kDx[d], ny = cy + kDy[d];
                if (bm.IsWallXY(nx, ny)) continue;
                int nc = bm.Idx(nx, ny);
                if (has_box[nc] || dist[nc] >= 0) continue;
                dist[nc] = dist[c] + 1;
                prev_cell[nc] = c;
                prev_dir[nc] = d;
                q.push(nc);
            }
        }
    };

    std::vector<Node> nodes;
    nodes.reserve(100000);
    std::unordered_map<std::string, std::pair<int, int>> best_pm; // key -> (pushes, moves)
    std::priority_queue<PQItem, std::vector<PQItem>, std::greater<PQItem>> pq;

    std::vector<int> dist, prev_cell, prev_dir;
    int min_cell = 0;
    computeReach(bm.start_player, bm.start_boxes, dist, prev_cell, prev_dir, min_cell);

    int h0 = bm.HeuristicMatching(bm.start_boxes);
    nodes.push_back({bm.start_player, bm.start_boxes, -1, "", 0, 0});
    best_pm[EncodeKey(min_cell, bm.start_boxes)] = {0, 0};
    pq.push({h0, h0, 0, 0});

    while (!pq.empty()) {
        PQItem top = pq.top();
        pq.pop();
        const int cur_id = top.id;
        const int cur_p = nodes[cur_id].pushes;
        const int cur_m = nodes[cur_id].moves;
        const int cur_player = nodes[cur_id].player;
        const std::vector<uint16_t> cur_boxes = nodes[cur_id].boxes;

        if (bm.IsSolved(cur_boxes)) {
            std::vector<std::string> segs;
            for (int id = cur_id; nodes[id].parent >= 0; id = nodes[id].parent) {
                segs.push_back(nodes[id].segment);
            }
            std::reverse(segs.begin(), segs.end());
            std::string path;
            for (const auto& s : segs) path += s;
            sr.solved = true;
            sr.actions = path;
            sr.stop_reason = "solved";
            break;
        }

        computeReach(cur_player, cur_boxes, dist, prev_cell, prev_dir, min_cell);
        std::string cur_key = EncodeKey(min_cell, cur_boxes);
        auto it_cur = best_pm.find(cur_key);
        if (it_cur != best_pm.end() &&
            std::make_pair(cur_p, cur_m) > it_cur->second) {
            continue;
        }

        if (++sr.expansions >= max_expansions) {
            sr.stop_reason = "max_expansions";
            break;
        }

        std::vector<uint8_t> has_box(bm.num_cells, 0);
        for (uint16_t b : cur_boxes) has_box[b] = 1;

        for (size_t bi = 0; bi < cur_boxes.size(); ++bi) {
            int bc = cur_boxes[bi];
            int bx = bc % bm.w, by = bc / bm.w;
            for (int d = 0; d < 4; ++d) {
                int pfrom_x = bx - kDx[d];
                int pfrom_y = by - kDy[d];
                int bto_x = bx + kDx[d];
                int bto_y = by + kDy[d];
                if (bm.IsWallXY(pfrom_x, pfrom_y) || bm.IsWallXY(bto_x, bto_y)) continue;
                int pfrom = bm.Idx(pfrom_x, pfrom_y);
                int bto = bm.Idx(bto_x, bto_y);
                if (dist[pfrom] < 0) continue;
                if (has_box[bto] || bm.dead_square[bto]) continue;

                std::vector<uint16_t> next_boxes = cur_boxes;
                next_boxes[bi] = static_cast<uint16_t>(bto);
                std::sort(next_boxes.begin(), next_boxes.end());

                if (bm.Has2x2FreezeDeadlock(next_boxes, bto)) continue;
                int nh = bm.HeuristicMatching(next_boxes);
                if (nh >= kInf) continue;

                // Canonical reachable player component after push (player now stands at bc)
                std::vector<int> ndist, nprev_c, nprev_d;
                int nmin_cell = 0;
                computeReach(bc, next_boxes, ndist, nprev_c, nprev_d, nmin_cell);

                int np = cur_p + 1;
                int nm = cur_m + dist[pfrom] + 1;
                std::string nkey = EncodeKey(nmin_cell, next_boxes);
                auto it_n = best_pm.find(nkey);
                if (it_n != best_pm.end() &&
                    std::make_pair(np, nm) >= it_n->second) {
                    continue;
                }

                // Reconstruct walk + push
                std::string seg;
                seg.reserve(dist[pfrom] + 1);
                for (int c = pfrom; prev_cell[c] >= 0; c = prev_cell[c]) {
                    seg.push_back(kDirChar[prev_dir[c]]);
                }
                std::reverse(seg.begin(), seg.end());
                seg.push_back(kDirChar[d]);

                best_pm[nkey] = {np, nm};
                int nid = static_cast<int>(nodes.size());
                nodes.push_back({bc, std::move(next_boxes), cur_id, std::move(seg), np, nm});
                pq.push({np + nh, nh, nm, nid});
            }
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    sr.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return sr;
}

} // namespace

int main(int argc, char** argv) {
    std::string mode = "solve";
    std::string level_path;
    std::string solver = "tas_min_moves";
    std::string actions_arg;
    int max_expansions = 250000;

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
    if (solver == "baseline_greedy") {
        sr = SolveMoveSpace(bm, true, max_expansions);
    } else if (solver == "tas_min_moves") {
        sr = SolveMoveSpace(bm, false, max_expansions);
    } else if (solver == "tas_min_pushes") {
        sr = SolvePushSpaceOptimal(bm, max_expansions);
    } else {
        std::cerr << "Unknown solver: " << solver << "\n";
        return 2;
    }

    ReplayResult rr = RunReplay(rows, sr.actions);
    std::cout << "{\n"
              << "  \"solver\": \"" << JsonEscape(solver) << "\",\n"
              << "  \"solved\": " << (sr.solved && rr.solved ? "true" : "false") << ",\n"
              << "  \"stop_reason\": \"" << JsonEscape(sr.stop_reason) << "\",\n"
              << "  \"expansions\": " << sr.expansions << ",\n"
              << "  \"elapsed_ms\": " << sr.elapsed_ms << ",\n"
              << "  \"width\": " << bm.w << ",\n"
              << "  \"height\": " << bm.h << ",\n"
              << "  \"boxes\": " << bm.start_boxes.size() << ",\n"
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
