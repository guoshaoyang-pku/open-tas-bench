#include <algorithm>
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <queue>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include "HRD_cal.h"

using namespace std;

struct Puzzle {
    string id;
    string tier;
    string description;
    unsigned long long code;
};

static const vector<Puzzle> PUZZLES = {
    {"exit_sprint_3",     "easy",         "Cao Cao near exit, 3-move sprint (Hengdao Lima endgame)", 0xCAAF07C00ULL},
    {"corner_turn_7",     "easy",         "Lower-left corner turn, 7-move endgame",                   0x8AAF70C00ULL},
    {"lower_gate_14",     "easy_medium",  "Lower gate clearance, 14-move branch",                     0x8AEC8F400ULL},
    {"mid_shift_20",      "medium",       "Mid-board 4FEA13400 branch, 20 optimal moves",             0x9DB0A7C00ULL},
    {"si_mian_chu_ge_34", "medium",       "Symmetric four-vertical layout, 34 optimal moves",         0x1A9B30C00ULL},
    {"mid_labyrinth_52",  "hard",         "Upper-right labyrinth state, 52 optimal moves",            0x2ECA87C00ULL},
    {"hengdao_lima_81",   "classic_hard", "Classic Hengdao Lima (Pennant Puzzle), 81 optimal moves",  0x1A9BF0C00ULL},
    {"doc_example_138",   "extreme",      "Upstream README Example 2 (4FEA13400), 138 optimal moves", 0x4FEA13400ULL},
};

struct Piece {
    int type; // 0=2x2, 1=2x1, 2=1x2, 3=1x1
    int x, y;
};

struct Board {
    int grid[4][5];
    vector<Piece> pieces;
    unsigned long long code;
};

static bool decode_code(unsigned long long code, Board &b) {
    for (int x = 0; x < 4; x++)
        for (int y = 0; y < 5; y++)
            b.grid[x][y] = -1;
    b.pieces.clear();
    b.code = code;

    int pos0 = (int)((code >> 32) & 0xFULL);
    int x0 = pos0 % 4;
    int y0 = pos0 / 4;
    if (x0 >= 3 || y0 >= 4) return false;
    b.pieces.push_back({0, x0, y0});
    b.grid[x0][y0] = 0;
    b.grid[x0 + 1][y0] = 0;
    b.grid[x0][y0 + 1] = 0;
    b.grid[x0 + 1][y0 + 1] = 0;

    int shift = 30;
    int pid = 1;
    for (int y = 0; y < 5; y++) {
        for (int x = 0; x < 4; x++) {
            if (b.grid[x][y] != -1) continue;
            if (shift < 0) return false;
            int t = (int)((code >> shift) & 0x3ULL);
            shift -= 2;
            if (t == 0) {
                b.grid[x][y] = -2;
            } else if (t == 1) {
                if (x + 1 >= 4 || b.grid[x + 1][y] != -1) return false;
                b.pieces.push_back({1, x, y});
                b.grid[x][y] = pid;
                b.grid[x + 1][y] = pid;
                pid++;
            } else if (t == 2) {
                if (y + 1 >= 5 || b.grid[x][y + 1] != -1) return false;
                b.pieces.push_back({2, x, y});
                b.grid[x][y] = pid;
                b.grid[x][y + 1] = pid;
                pid++;
            } else {
                b.pieces.push_back({3, x, y});
                b.grid[x][y] = pid;
                pid++;
            }
        }
    }
    for (int x = 0; x < 4; x++)
        for (int y = 0; y < 5; y++)
            if (b.grid[x][y] == -2) b.grid[x][y] = -1;
    return true;
}

static unsigned long long encode_board(const int grid[4][5], const vector<Piece> &pieces) {
    unsigned long long code = 0;
    int pos0 = pieces[0].y * 4 + pieces[0].x;
    code |= ((unsigned long long)pos0) << 32;
    bool seen[4][5] = {};
    seen[pieces[0].x][pieces[0].y] = true;
    seen[pieces[0].x + 1][pieces[0].y] = true;
    seen[pieces[0].x][pieces[0].y + 1] = true;
    seen[pieces[0].x + 1][pieces[0].y + 1] = true;

    int shift = 30;
    for (int y = 0; y < 5; y++) {
        for (int x = 0; x < 4; x++) {
            if (seen[x][y]) continue;
            int id = grid[x][y];
            unsigned long long val = 0;
            if (id == -1) {
                val = 0;
                seen[x][y] = true;
            } else {
                int t = pieces[id].type;
                val = (unsigned long long)t;
                seen[x][y] = true;
                if (t == 1) seen[x + 1][y] = true;
                else if (t == 2) seen[x][y + 1] = true;
            }
            code |= (val << shift);
            shift -= 2;
        }
    }
    return code;
}

static void piece_dims(int type, int &w, int &h) {
    if (type == 0) { w = 2; h = 2; }
    else if (type == 1) { w = 2; h = 1; }
    else if (type == 2) { w = 1; h = 2; }
    else { w = 1; h = 1; }
}

static vector<unsigned long long> generate_neighbors(unsigned long long code) {
    Board b;
    decode_code(code, b);
    vector<unsigned long long> out;
    unordered_set<unsigned long long> dedup;

    const int dx[4] = {0, 0, -1, 1};
    const int dy[4] = {-1, 1, 0, 0};

    for (int pid = 0; pid < (int)b.pieces.size(); pid++) {
        int w, h;
        piece_dims(b.pieces[pid].type, w, h);
        int sx = b.pieces[pid].x;
        int sy = b.pieces[pid].y;

        for (int ix = 0; ix < w; ix++)
            for (int iy = 0; iy < h; iy++)
                b.grid[sx + ix][sy + iy] = -1;

        bool vis[4][5] = {};
        queue<pair<int, int>> q;
        vis[sx][sy] = true;
        q.push({sx, sy});

        while (!q.empty()) {
            auto [cx, cy] = q.front();
            q.pop();
            for (int d = 0; d < 4; d++) {
                int nx = cx + dx[d];
                int ny = cy + dy[d];
                if (nx < 0 || ny < 0 || nx + w > 4 || ny + h > 5) continue;
                if (vis[nx][ny]) continue;
                bool ok = true;
                for (int ix = 0; ix < w && ok; ix++)
                    for (int iy = 0; iy < h && ok; iy++)
                        if (b.grid[nx + ix][ny + iy] != -1) ok = false;
                if (!ok) continue;
                vis[nx][ny] = true;
                q.push({nx, ny});

                for (int ix = 0; ix < w; ix++)
                    for (int iy = 0; iy < h; iy++)
                        b.grid[nx + ix][ny + iy] = pid;
                b.pieces[pid].x = nx;
                b.pieces[pid].y = ny;
                unsigned long long nc = encode_board(b.grid, b.pieces);
                if (nc != code && dedup.insert(nc).second) {
                    out.push_back(nc);
                }
                for (int ix = 0; ix < w; ix++)
                    for (int iy = 0; iy < h; iy++)
                        b.grid[nx + ix][ny + iy] = -1;
            }
        }

        b.pieces[pid].x = sx;
        b.pieces[pid].y = sy;
        for (int ix = 0; ix < w; ix++)
            for (int iy = 0; iy < h; iy++)
                b.grid[sx + ix][sy + iy] = pid;
    }

    sort(out.begin(), out.end());
    return out;
}

static int heuristic_manhattan(unsigned long long code) {
    int pos0 = (int)((code >> 32) & 0xFULL);
    int x0 = pos0 % 4;
    int y0 = pos0 / 4;
    return abs(x0 - 1) + abs(y0 - 3);
}

static string format_hex_code(unsigned long long code) {
    ostringstream oss;
    oss << uppercase << hex << setw(9) << setfill('0') << code;
    return oss.str();
}

static string render_board_str(unsigned long long code) {
    Board b;
    decode_code(code, b);
    vector<string> rows(5, "....");
    for (int y = 0; y < 5; y++) {
        for (int x = 0; x < 4; x++) {
            int id = b.grid[x][y];
            if (id == -1) rows[y][x] = '.';
            else {
                int t = b.pieces[id].type;
                if (t == 0) rows[y][x] = 'C';
                else if (t == 1) rows[y][x] = 'H';
                else if (t == 2) rows[y][x] = 'V';
                else rows[y][x] = 'S';
            }
        }
    }
    string res;
    for (int y = 0; y < 5; y++) {
        if (y) res += "\n";
        res += rows[y];
    }
    return res;
}

static string json_escape(const string &s) {
    string out;
    for (char c : s) {
        if (c == '\\') out += "\\\\";
        else if (c == '"') out += "\\\"";
        else if (c == '\n') out += "\\n";
        else out += c;
    }
    return out;
}

struct SolveResult {
    bool solved = false;
    bool budget_exceeded = false;
    vector<unsigned long long> path;
    int nodes_expanded = 0;
    long long elapsed_us = 0;
};

static SolveResult run_baseline_bounded_greedy(unsigned long long start, int max_nodes, int max_depth) {
    auto t0 = chrono::steady_clock::now();
    SolveResult res;

    struct Node {
        int h;
        int depth;
        unsigned long long code;
        bool operator>(const Node &o) const {
            if (h != o.h) return h > o.h;
            if (depth != o.depth) return depth > o.depth;
            return code > o.code;
        }
    };

    priority_queue<Node, vector<Node>, greater<Node>> pq;
    unordered_set<unsigned long long> visited;
    unordered_map<unsigned long long, unsigned long long> parent;

    pq.push({heuristic_manhattan(start), 0, start});
    visited.insert(start);
    unsigned long long best_code = start;
    int best_h = heuristic_manhattan(start);
    int best_depth = 0;

    while (!pq.empty()) {
        if (res.nodes_expanded >= max_nodes) {
            res.budget_exceeded = true;
            break;
        }
        Node cur = pq.top();
        pq.pop();
        res.nodes_expanded++;

        if (cur.h < best_h || (cur.h == best_h && cur.depth < best_depth)) {
            best_h = cur.h;
            best_depth = cur.depth;
            best_code = cur.code;
        }

        if (((cur.code >> 32) & 0xFULL) == 0xDULL) {
            res.solved = true;
            best_code = cur.code;
            break;
        }
        if (cur.depth >= max_depth) continue;

        auto nbrs = generate_neighbors(cur.code);
        for (unsigned long long nc : nbrs) {
            if (visited.insert(nc).second) {
                parent[nc] = cur.code;
                pq.push({heuristic_manhattan(nc), cur.depth + 1, nc});
            }
        }
    }

    unsigned long long c = best_code;
    res.path.push_back(c);
    while (c != start) {
        c = parent[c];
        res.path.push_back(c);
    }
    reverse(res.path.begin(), res.path.end());

    auto t1 = chrono::steady_clock::now();
    res.elapsed_us = chrono::duration_cast<chrono::microseconds>(t1 - t0).count();
    return res;
}

static SolveResult run_tas_upstream_bfs(unsigned long long start) {
    auto t0 = chrono::steady_clock::now();
    SolveResult res;
    HRD_cal cal;
    vector<unsigned long long> path = cal.Calculate(start);
    if (!path.empty() && ((path.back() >> 32) & 0xFULL) == 0xDULL) {
        res.solved = true;
        res.path = path;
        res.nodes_expanded = (int)path.size();
    } else {
        res.solved = false;
        res.path.push_back(start);
        res.nodes_expanded = 0;
    }
    auto t1 = chrono::steady_clock::now();
    res.elapsed_us = chrono::duration_cast<chrono::microseconds>(t1 - t0).count();
    return res;
}

int main(int argc, char **argv) {
    bool list_only = false;
    string level_id;
    string mode = "tas_upstream_bfs";
    int max_nodes = 120;
    int max_depth = 18;

    for (int i = 1; i < argc; i++) {
        string a = argv[i];
        if (a == "--list") list_only = true;
        else if (a == "--level" && i + 1 < argc) level_id = argv[++i];
        else if (a == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (a == "--budget" && i + 1 < argc) max_nodes = atoi(argv[++i]);
        else if (a == "--max-depth" && i + 1 < argc) max_depth = atoi(argv[++i]);
    }

    if (list_only) {
        for (auto &p : PUZZLES) {
            cout << p.id << " " << format_hex_code(p.code) << "\n";
        }
        return 0;
    }

    const Puzzle *target = nullptr;
    for (auto &p : PUZZLES) {
        if (p.id == level_id) {
            target = &p;
            break;
        }
    }
    if (!target) {
        cerr << "Unknown level: " << level_id << "\n";
        return 2;
    }

    SolveResult res;
    if (mode == "baseline_bounded_greedy") {
        res = run_baseline_bounded_greedy(target->code, max_nodes, max_depth);
    } else if (mode == "tas_upstream_bfs") {
        res = run_tas_upstream_bfs(target->code);
    } else {
        cerr << "Unknown mode: " << mode << "\n";
        return 3;
    }

    vector<string> actions;
    for (size_t i = 1; i < res.path.size(); i++) {
        actions.push_back(format_hex_code(res.path[i - 1]) + "->" + format_hex_code(res.path[i]));
    }

    unsigned long long final_code = res.path.empty() ? target->code : res.path.back();
    int moves = (int)actions.size();

    cout << "{\n";
    cout << "  \"level_id\": \"" << json_escape(target->id) << "\",\n";
    cout << "  \"tier\": \"" << json_escape(target->tier) << "\",\n";
    cout << "  \"description\": \"" << json_escape(target->description) << "\",\n";
    cout << "  \"mode\": \"" << json_escape(mode) << "\",\n";
    cout << "  \"start_code\": \"" << format_hex_code(target->code) << "\",\n";
    cout << "  \"final_code\": \"" << format_hex_code(final_code) << "\",\n";
    cout << "  \"solved\": " << (res.solved ? "true" : "false") << ",\n";
    cout << "  \"budget_exceeded\": " << (res.budget_exceeded ? "true" : "false") << ",\n";
    cout << "  \"moves\": " << moves << ",\n";
    cout << "  \"nodes_expanded\": " << res.nodes_expanded << ",\n";
    cout << "  \"elapsed_us\": " << res.elapsed_us << ",\n";
    cout << "  \"initial_board_str\": \"" << json_escape(render_board_str(target->code)) << "\",\n";
    cout << "  \"final_board_str\": \"" << json_escape(render_board_str(final_code)) << "\",\n";
    cout << "  \"actions\": [";
    for (size_t i = 0; i < actions.size(); i++) {
        if (i) cout << ", ";
        cout << "\"" << json_escape(actions[i]) << "\"";
    }
    cout << "]\n";
    cout << "}\n";
    return 0;
}
