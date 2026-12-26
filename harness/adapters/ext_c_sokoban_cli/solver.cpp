#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <limits>
#include <queue>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

using namespace std;

static const int DX[4] = {0, 0, -1, 1};
static const int DY[4] = {-1, 1, 0, 0};
static const char DCH[4] = {'U', 'D', 'L', 'R'};
static const int INF = 1'000'000;

struct Level {
    int w = 0, h = 0;
    vector<string> grid; // '*' wall, '?' goal, ' ' floor
    int px = 0, py = 0;
    vector<pair<int, int>> boxes;
    vector<pair<int, int>> goals;
    vector<vector<int>> cell_id; // -1 for wall
    int num_cells = 0;
    vector<pair<int, int>> id_to_xy;
    vector<int> goal_ids;
    vector<int> init_box_ids;
    int init_player_id = 0;
    vector<int> adj[4]; // neighbor cell id or -1
    vector<uint8_t> is_goal;
    vector<uint8_t> dead_square; // true if no box can ever reach any goal from here
    vector<vector<int>> pull_dist; // [goal_idx][cell_id] exact single-box push distance to goal
};

static Level load_level(const string &path) {
    ifstream fin(path);
    if (!fin) {
        cerr << "Cannot open " << path << "\n";
        exit(2);
    }
    vector<string> raw;
    string line;
    int maxw = 0;
    while (getline(fin, line)) {
        while (!line.empty() && (line.back() == '\r' || line.back() == '\n')) line.pop_back();
        if (line.empty()) continue;
        maxw = max(maxw, (int)line.size());
        raw.push_back(line);
    }
    Level lv;
    lv.h = (int)raw.size();
    lv.w = maxw;
    lv.grid.assign(lv.h, string(lv.w, ' '));
    for (int y = 0; y < lv.h; y++) {
        for (int x = 0; x < (int)raw[y].size(); x++) {
            char c = raw[y][x];
            if (c == '.') c = ' ';
            if (c == '@') {
                lv.px = x; lv.py = y;
                lv.grid[y][x] = ' ';
            } else if (c == '#') {
                lv.boxes.push_back({x, y});
                lv.grid[y][x] = ' ';
            } else if (c == '?') {
                lv.goals.push_back({x, y});
                lv.grid[y][x] = '?';
            } else if (c == '*') {
                lv.grid[y][x] = '*';
            } else {
                lv.grid[y][x] = ' ';
            }
        }
    }

    lv.cell_id.assign(lv.h, vector<int>(lv.w, -1));
    for (int y = 0; y < lv.h; y++) {
        for (int x = 0; x < lv.w; x++) {
            if (lv.grid[y][x] != '*') {
                lv.cell_id[y][x] = lv.num_cells++;
                lv.id_to_xy.push_back({x, y});
            }
        }
    }
    for (int d = 0; d < 4; d++) lv.adj[d].assign(lv.num_cells, -1);
    for (int id = 0; id < lv.num_cells; id++) {
        auto [x, y] = lv.id_to_xy[id];
        for (int d = 0; d < 4; d++) {
            int nx = x + DX[d], ny = y + DY[d];
            if (nx >= 0 && nx < lv.w && ny >= 0 && ny < lv.h) {
                lv.adj[d][id] = lv.cell_id[ny][nx];
            }
        }
    }
    lv.is_goal.assign(lv.num_cells, 0);
    for (auto [gx, gy] : lv.goals) {
        int gid = lv.cell_id[gy][gx];
        lv.goal_ids.push_back(gid);
        lv.is_goal[gid] = 1;
    }
    for (auto [bx, by] : lv.boxes) lv.init_box_ids.push_back(lv.cell_id[by][bx]);
    sort(lv.init_box_ids.begin(), lv.init_box_ids.end());
    lv.init_player_id = lv.cell_id[lv.py][lv.px];

    // Reverse pull-BFS from each goal to compute exact single-box push distance & dead squares
    int ng = (int)lv.goal_ids.size();
    lv.pull_dist.assign(ng, vector<int>(lv.num_cells, INF));
    lv.dead_square.assign(lv.num_cells, 1);
    for (int gi = 0; gi < ng; gi++) {
        int start = lv.goal_ids[gi];
        queue<int> q;
        lv.pull_dist[gi][start] = 0;
        lv.dead_square[start] = 0;
        q.push(start);
        while (!q.empty()) {
            int cur = q.front(); q.pop();
            int dist = lv.pull_dist[gi][cur];
            // A box at 'prev' can be pushed in direction d to 'cur' if player can stand at 'prev - d'
            for (int d = 0; d < 4; d++) {
                int opp = d ^ 1; // 0<->1 (U<->D), 2<->3 (L<->R)
                int prev = lv.adj[opp][cur];
                if (prev == -1) continue;
                int pstand = lv.adj[opp][prev];
                if (pstand == -1) continue;
                if (lv.pull_dist[gi][prev] > dist + 1) {
                    lv.pull_dist[gi][prev] = dist + 1;
                    lv.dead_square[prev] = 0;
                    q.push(prev);
                }
            }
        }
    }
    return lv;
}

static int hungarian_min_cost(const vector<vector<int>> &cost) {
    int n = (int)cost.size();
    if (n == 0) return 0;
    vector<int> u(n + 1, 0), v(n + 1, 0), p(n + 1, 0), way(n + 1, 0);
    for (int i = 1; i <= n; i++) {
        p[0] = i;
        int j0 = 0;
        vector<int> minv(n + 1, INF * 2);
        vector<uint8_t> used(n + 1, 0);
        do {
            used[j0] = 1;
            int i0 = p[j0];
            int delta = INF * 2, j1 = 0;
            for (int j = 1; j <= n; j++) {
                if (!used[j]) {
                    int cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
                    if (cur < minv[j]) {
                        minv[j] = cur;
                        way[j] = j0;
                    }
                    if (minv[j] < delta) {
                        delta = minv[j];
                        j1 = j;
                    }
                }
            }
            for (int j = 0; j <= n; j++) {
                if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
                else { minv[j] -= delta; }
            }
            j0 = j1;
        } while (p[j0] != 0);
        do {
            int j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
        } while (j0 != 0);
    }
    int ans = -v[0];
    return ans >= INF ? INF : ans;
}

static int compute_heuristic(const Level &lv, const vector<int> &boxes) {
    int nb = (int)boxes.size();
    int ng = (int)lv.goal_ids.size();
    if (nb != ng) return 0;
    vector<vector<int>> cost(nb, vector<int>(ng, INF));
    for (int i = 0; i < nb; i++) {
        int b = boxes[i];
        if (lv.dead_square[b]) return INF;
        for (int j = 0; j < ng; j++) {
            cost[i][j] = lv.pull_dist[j][b];
        }
    }
    return hungarian_min_cost(cost);
}

static int compute_manhattan_h(const Level &lv, const vector<int> &boxes) {
    int total = 0;
    for (int b : boxes) {
        auto [bx, by] = lv.id_to_xy[b];
        int best = INF;
        for (int g : lv.goal_ids) {
            auto [gx, gy] = lv.id_to_xy[g];
            best = min(best, abs(bx - gx) + abs(by - gy));
        }
        total += best;
    }
    return total;
}

static bool is_2x2_deadlock(const Level &lv, int b, const vector<uint8_t> &has_box) {
    auto [x, y] = lv.id_to_xy[b];
    // Check all 4 2x2 quads containing (x,y)
    const int qdx[4] = {-1, 0, -1, 0};
    const int qdy[4] = {-1, -1, 0, 0};
    for (int q = 0; q < 4; q++) {
        int x0 = x + qdx[q], y0 = y + qdy[q];
        bool blocked_all = true;
        bool has_unsolved_box = false;
        for (int dy = 0; dy < 2; dy++) {
            for (int dx = 0; dx < 2; dx++) {
                int cx = x0 + dx, cy = y0 + dy;
                if (cx < 0 || cx >= lv.w || cy < 0 || cy >= lv.h) continue;
                int cid = lv.cell_id[cy][cx];
                if (cid == -1) continue; // wall
                if (has_box[cid]) {
                    if (!lv.is_goal[cid]) has_unsolved_box = true;
                } else {
                    blocked_all = false;
                }
            }
        }
        if (blocked_all && has_unsolved_box) return true;
    }
    return false;
}

struct StateKey {
    int pnorm;
    vector<int> boxes;
    bool operator==(const StateKey &o) const {
        return pnorm == o.pnorm && boxes == o.boxes;
    }
};

struct StateKeyHash {
    size_t operator()(const StateKey &k) const {
        uint64_t h = (uint64_t)k.pnorm * 0x9e3779b97f4a7c15ULL;
        for (int b : k.boxes) {
            h ^= (uint64_t)b + 0x9e3779b97f4a7c15ULL + (h << 6) + (h >> 2);
        }
        return (size_t)h;
    }
};

static int compute_reachable(const Level &lv, int start_p, const vector<uint8_t> &has_box,
                             vector<int> &dist, vector<int> &parent, vector<int8_t> &pdir) {
    dist.assign(lv.num_cells, -1);
    parent.assign(lv.num_cells, -1);
    pdir.assign(lv.num_cells, -1);
    queue<int> q;
    dist[start_p] = 0;
    q.push(start_p);
    int min_id = start_p;
    while (!q.empty()) {
        int u = q.front(); q.pop();
        if (u < min_id) min_id = u;
        for (int d = 0; d < 4; d++) {
            int v = lv.adj[d][u];
            if (v == -1 || has_box[v] || dist[v] != -1) continue;
            dist[v] = dist[u] + 1;
            parent[v] = u;
            pdir[v] = (int8_t)d;
            q.push(v);
        }
    }
    return min_id;
}

static bool is_solved_boxes(const Level &lv, const vector<int> &boxes) {
    for (int b : boxes) {
        if (!lv.is_goal[b]) return false;
    }
    return true;
}

static int count_on_goal(const Level &lv, const vector<int> &boxes) {
    int c = 0;
    for (int b : boxes) if (lv.is_goal[b]) c++;
    return c;
}

struct NodeRec {
    int parent_idx;
    int push_box_from;
    int push_dir;
    int p_before;
    int g_pushes;
    int g_moves;
    int h;
    int p_cur;
    vector<int> boxes;
};

static string reconstruct_actions(const Level &lv, const vector<NodeRec> &nodes, int end_idx) {
    vector<int> chain;
    for (int cur = end_idx; cur != -1; cur = nodes[cur].parent_idx) {
        chain.push_back(cur);
    }
    reverse(chain.begin(), chain.end());
    string out;
    vector<uint8_t> has_box(lv.num_cells, 0);
    vector<int> dist, parent;
    vector<int8_t> pdir;
    for (size_t i = 1; i < chain.size(); i++) {
        const NodeRec &prev = nodes[chain[i - 1]];
        const NodeRec &cur = nodes[chain[i]];
        fill(has_box.begin(), has_box.end(), 0);
        for (int b : prev.boxes) has_box[b] = 1;
        compute_reachable(lv, prev.p_cur, has_box, dist, parent, pdir);
        string walk;
        for (int c = cur.p_before; c != prev.p_cur; c = parent[c]) {
            walk.push_back(DCH[pdir[c]]);
        }
        reverse(walk.begin(), walk.end());
        out += walk;
        out.push_back(DCH[cur.push_dir]);
    }
    return out;
}

static void run_astar(const Level &lv, int max_expansions, bool use_deadlock_and_hungarian, bool greedy_mode) {
    vector<NodeRec> nodes;
    nodes.reserve(min(max_expansions + 16, 200000));

    vector<uint8_t> has_box(lv.num_cells, 0);
    for (int b : lv.init_box_ids) has_box[b] = 1;
    vector<int> dist, parent;
    vector<int8_t> pdir;
    int pnorm0 = compute_reachable(lv, lv.init_player_id, has_box, dist, parent, pdir);
    int h0 = use_deadlock_and_hungarian ? compute_heuristic(lv, lv.init_box_ids)
                                        : compute_manhattan_h(lv, lv.init_box_ids);

    NodeRec root;
    root.parent_idx = -1;
    root.push_box_from = -1;
    root.push_dir = -1;
    root.p_before = -1;
    root.g_pushes = 0;
    root.g_moves = 0;
    root.h = h0;
    root.p_cur = lv.init_player_id;
    root.boxes = lv.init_box_ids;
    nodes.push_back(root);

    struct PQItem {
        int f;
        int g_moves;
        int g_pushes;
        int idx;
        bool operator>(const PQItem &o) const {
            if (f != o.f) return f > o.f;
            if (g_pushes != o.g_pushes) return g_pushes > o.g_pushes;
            if (g_moves != o.g_moves) return g_moves > o.g_moves;
            return idx > o.idx;
        }
    };

    priority_queue<PQItem, vector<PQItem>, greater<PQItem>> pq;
    unordered_map<StateKey, pair<int, int>, StateKeyHash> best_cost;
    StateKey k0{pnorm0, lv.init_box_ids};
    best_cost[k0] = {0, 0};
    pq.push({greedy_mode ? h0 : h0, 0, 0, 0});

    int best_idx = 0;
    int best_on_goal = count_on_goal(lv, lv.init_box_ids);
    int best_h = h0;
    int expanded = 0;
    bool solved = is_solved_boxes(lv, lv.init_box_ids);
    int solved_idx = solved ? 0 : -1;

    while (!pq.empty() && !solved && expanded < max_expansions) {
        PQItem top = pq.top(); pq.pop();
        int idx = top.idx;
        NodeRec cur = nodes[idx]; // copy because nodes may realloc

        fill(has_box.begin(), has_box.end(), 0);
        for (int b : cur.boxes) has_box[b] = 1;
        int pnorm = compute_reachable(lv, cur.p_cur, has_box, dist, parent, pdir);
        StateKey ck{pnorm, cur.boxes};
        auto it = best_cost.find(ck);
        if (it != best_cost.end() &&
            (it->second.first < cur.g_pushes ||
             (it->second.first == cur.g_pushes && it->second.second < cur.g_moves))) {
            continue;
        }

        expanded++;

        for (int bi = 0; bi < (int)cur.boxes.size(); bi++) {
            int bpos = cur.boxes[bi];
            for (int d = 0; d < 4; d++) {
                int opp = d ^ 1;
                int pstand = lv.adj[opp][bpos];
                int bnext = lv.adj[d][bpos];
                if (pstand == -1 || bnext == -1) continue;
                if (dist[pstand] == -1) continue;
                if (has_box[bnext]) continue;
                if (use_deadlock_and_hungarian && lv.dead_square[bnext]) continue;

                vector<int> nboxes = cur.boxes;
                nboxes[bi] = bnext;
                sort(nboxes.begin(), nboxes.end());

                if (use_deadlock_and_hungarian) {
                    has_box[bpos] = 0;
                    has_box[bnext] = 1;
                    bool dead2x2 = is_2x2_deadlock(lv, bnext, has_box);
                    has_box[bnext] = 0;
                    has_box[bpos] = 1;
                    if (dead2x2) continue;
                }

                int ng_p = cur.g_pushes + 1;
                int ng_m = cur.g_moves + dist[pstand] + 1;

                has_box[bpos] = 0;
                has_box[bnext] = 1;
                vector<int> ndist, npar;
                vector<int8_t> npdir;
                int npnorm = compute_reachable(lv, bpos, has_box, ndist, npar, npdir);
                has_box[bnext] = 0;
                has_box[bpos] = 1;

                StateKey nk{npnorm, nboxes};
                auto nit = best_cost.find(nk);
                if (nit != best_cost.end() &&
                    (nit->second.first < ng_p ||
                     (nit->second.first == ng_p && nit->second.second <= ng_m))) {
                    continue;
                }

                int nh = use_deadlock_and_hungarian ? compute_heuristic(lv, nboxes)
                                                    : compute_manhattan_h(lv, nboxes);
                if (nh >= INF) continue;

                best_cost[nk] = {ng_p, ng_m};
                int nidx = (int)nodes.size();
                NodeRec nxt;
                nxt.parent_idx = idx;
                nxt.push_box_from = bpos;
                nxt.push_dir = d;
                nxt.p_before = pstand;
                nxt.g_pushes = ng_p;
                nxt.g_moves = ng_m;
                nxt.h = nh;
                nxt.p_cur = bpos;
                nxt.boxes = std::move(nboxes);
                nodes.push_back(std::move(nxt));

                int og = count_on_goal(lv, nodes[nidx].boxes);
                if (og > best_on_goal || (og == best_on_goal && nh < best_h)) {
                    best_on_goal = og;
                    best_h = nh;
                    best_idx = nidx;
                }

                if (is_solved_boxes(lv, nodes[nidx].boxes)) {
                    solved = true;
                    solved_idx = nidx;
                    break;
                }

                int fscore = greedy_mode ? nh : (ng_p + nh);
                pq.push({fscore, ng_m, ng_p, nidx});
            }
            if (solved) break;
        }
    }

    int chosen = solved ? solved_idx : best_idx;
    string actions = reconstruct_actions(lv, nodes, chosen);
    bool budget_exceeded = (!solved && expanded >= max_expansions);

    cout << "{\"solved\":" << (solved ? "true" : "false")
         << ",\"budget_exceeded\":" << (budget_exceeded ? "true" : "false")
         << ",\"expanded\":" << expanded
         << ",\"pushes\":" << nodes[chosen].g_pushes
         << ",\"moves\":" << (int)actions.size()
         << ",\"actions\":\"" << actions << "\"}\n";
}

int main(int argc, char **argv) {
    if (argc < 3) {
        cerr << "usage: " << argv[0] << " <map_file> <policy> [max_expansions]\n";
        return 1;
    }
    string map_path = argv[1];
    string policy = argv[2];
    int max_exp = (argc >= 4) ? atoi(argv[3]) : 200000;

    Level lv = load_level(map_path);
    if (policy == "bfs_greedy_baseline") {
        run_astar(lv, max_exp, false, true);
    } else if (policy == "astar_deadlock_tas") {
        run_astar(lv, max_exp, true, false);
    } else {
        cerr << "unknown policy: " << policy << "\n";
        return 1;
    }
    return 0;
}
