// Deterministic headless Sokoban replay verifier and bounded plain BFS baseline
// for open-tas-bench adapter ext_cpp_sokoban_amanekai.
#include <algorithm>
#include <chrono>
#include <cstdint>
#include <iostream>
#include <queue>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

struct Board {
    int W = 0, H = 0;
    std::vector<uint8_t> wall;
    std::vector<uint8_t> goal;
    int start_player = -1;
    std::vector<int> start_boxes;
    int goal_count = 0;
};

static bool parse_board(std::istream& in, Board& b) {
    std::vector<std::string> rows;
    std::string line;
    while (std::getline(in, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (!line.empty() || !rows.empty()) rows.push_back(line);
    }
    while (!rows.empty() && rows.back().empty()) rows.pop_back();
    if (rows.empty()) return false;
    b.H = static_cast<int>(rows.size());
    b.W = 0;
    for (const auto& r : rows) b.W = std::max(b.W, static_cast<int>(r.size()));
    if (b.W <= 0 || b.H <= 0) return false;
    int n = b.W * b.H;
    b.wall.assign(n, 0);
    b.goal.assign(n, 0);
    b.start_boxes.clear();
    b.goal_count = 0;
    b.start_player = -1;
    for (int r = 0; r < b.H; ++r) {
        for (int c = 0; c < b.W; ++c) {
            char ch = (c < static_cast<int>(rows[r].size())) ? rows[r][c] : '#';
            int idx = r * b.W + c;
            if (ch == '#') {
                b.wall[idx] = 1;
            } else if (ch == '.') {
                b.goal[idx] = 1;
                b.goal_count++;
            } else if (ch == '$') {
                b.start_boxes.push_back(idx);
            } else if (ch == '*') {
                b.goal[idx] = 1;
                b.goal_count++;
                b.start_boxes.push_back(idx);
            } else if (ch == '@') {
                b.start_player = idx;
            } else if (ch == '+') {
                b.goal[idx] = 1;
                b.goal_count++;
                b.start_player = idx;
            }
        }
    }
    std::sort(b.start_boxes.begin(), b.start_boxes.end());
    return b.start_player >= 0 && !b.start_boxes.empty() &&
           static_cast<int>(b.start_boxes.size()) == b.goal_count;
}

static std::string encode_state(int player, const std::vector<int>& boxes) {
    std::string s;
    s.resize(2 + boxes.size() * 2);
    s[0] = static_cast<char>(player & 0xFF);
    s[1] = static_cast<char>((player >> 8) & 0xFF);
    for (size_t i = 0; i < boxes.size(); ++i) {
        s[2 + i * 2] = static_cast<char>(boxes[i] & 0xFF);
        s[3 + i * 2] = static_cast<char>((boxes[i] >> 8) & 0xFF);
    }
    return s;
}

static int count_on_goal(const Board& b, const std::vector<int>& boxes) {
    int c = 0;
    for (int pos : boxes) if (b.goal[pos]) c++;
    return c;
}

static bool verify_replay(const Board& b, const std::string& actions,
                          int& out_moves, int& out_pushes, int& out_on_goal,
                          int& out_player, std::vector<int>& out_boxes,
                          std::string& out_canonical, bool& out_solved, std::string& err) {
    int player = b.start_player;
    std::vector<int> boxes = b.start_boxes;
    int pushes = 0;
    out_canonical.clear();
    out_canonical.reserve(actions.size());

    for (size_t i = 0; i < actions.size(); ++i) {
        char ch = actions[i];
        int dr = 0, dc = 0;
        char lc = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
        if (lc == 'u') dr = -1;
        else if (lc == 'd') dr = 1;
        else if (lc == 'l') dc = -1;
        else if (lc == 'r') dc = 1;
        else {
            err = std::string("invalid action char at ") + std::to_string(i) + ": " + ch;
            return false;
        }
        int pr = player / b.W, pc = player % b.W;
        int nr = pr + dr, nc = pc + dc;
        if (nr < 0 || nr >= b.H || nc < 0 || nc >= b.W) {
            err = "out of bounds move at " + std::to_string(i);
            return false;
        }
        int nidx = nr * b.W + nc;
        if (b.wall[nidx]) {
            err = "walk into wall at " + std::to_string(i);
            return false;
        }
        auto it = std::find(boxes.begin(), boxes.end(), nidx);
        if (it != boxes.end()) {
            int br = nr + dr, bc = nc + dc;
            if (br < 0 || br >= b.H || bc < 0 || bc >= b.W) {
                err = "push out of bounds at " + std::to_string(i);
                return false;
            }
            int bidx = br * b.W + bc;
            if (b.wall[bidx] || std::find(boxes.begin(), boxes.end(), bidx) != boxes.end()) {
                err = "blocked push at " + std::to_string(i);
                return false;
            }
            *it = bidx;
            std::sort(boxes.begin(), boxes.end());
            player = nidx;
            pushes++;
            out_canonical.push_back(static_cast<char>(std::toupper(static_cast<unsigned char>(lc))));
        } else {
            player = nidx;
            out_canonical.push_back(lc);
        }
    }
    out_moves = static_cast<int>(out_canonical.size());
    out_pushes = pushes;
    out_on_goal = count_on_goal(b, boxes);
    out_player = player;
    out_boxes = boxes;
    out_solved = (out_on_goal == b.goal_count);
    return true;
}

struct Node {
    int player;
    std::vector<int> boxes;
    int parent;
    char action;
    int depth;
};

static std::string reconstruct(const std::vector<Node>& nodes, int idx) {
    std::string rev;
    while (idx > 0) {
        rev.push_back(nodes[idx].action);
        idx = nodes[idx].parent;
    }
    std::reverse(rev.begin(), rev.end());
    return rev;
}

static void run_baseline_bfs(const Board& b, int node_limit) {
    auto t0 = std::chrono::steady_clock::now();
    std::vector<Node> nodes;
    nodes.reserve(std::min(node_limit + 1024, 200000));
    std::unordered_map<std::string, int> seen;
    seen.reserve(std::min(node_limit * 2, 400000));

    nodes.push_back({b.start_player, b.start_boxes, -1, 0, 0});
    seen[encode_state(b.start_player, b.start_boxes)] = 0;

    std::queue<int> q;
    q.push(0);

    const int dr[4] = {-1, 1, 0, 0};
    const int dc[4] = {0, 0, -1, 1};
    const char mv[4] = {'u', 'd', 'l', 'r'};
    const char pv[4] = {'U', 'D', 'L', 'R'};

    int expanded = 0;
    int best_idx = 0;
    int best_on_goal = count_on_goal(b, b.start_boxes);
    int solved_idx = -1;

    if (best_on_goal == b.goal_count) {
        solved_idx = 0;
    }

    while (!q.empty() && expanded < node_limit && solved_idx < 0) {
        int cur = q.front();
        q.pop();
        expanded++;

        int pr = nodes[cur].player / b.W;
        int pc = nodes[cur].player % b.W;

        for (int d = 0; d < 4; ++d) {
            int nr = pr + dr[d], nc = pc + dc[d];
            if (nr < 0 || nr >= b.H || nc < 0 || nc >= b.W) continue;
            int nidx = nr * b.W + nc;
            if (b.wall[nidx]) continue;

            std::vector<int> nboxes = nodes[cur].boxes;
            auto it = std::find(nboxes.begin(), nboxes.end(), nidx);
            char act = mv[d];
            if (it != nboxes.end()) {
                int br = nr + dr[d], bc = nc + dc[d];
                if (br < 0 || br >= b.H || bc < 0 || bc >= b.W) continue;
                int bidx = br * b.W + bc;
                if (b.wall[bidx] || std::find(nboxes.begin(), nboxes.end(), bidx) != nboxes.end()) continue;
                *it = bidx;
                std::sort(nboxes.begin(), nboxes.end());
                act = pv[d];
            }

            std::string key = encode_state(nidx, nboxes);
            if (seen.find(key) != seen.end()) continue;
            int next_id = static_cast<int>(nodes.size());
            seen[key] = next_id;
            nodes.push_back({nidx, nboxes, cur, act, nodes[cur].depth + 1});
            q.push(next_id);

            int og = count_on_goal(b, nboxes);
            if (og > best_on_goal) {
                best_on_goal = og;
                best_idx = next_id;
            }
            if (og == b.goal_count) {
                solved_idx = next_id;
                break;
            }
        }
    }

    auto t1 = std::chrono::steady_clock::now();
    double ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    int target_idx = (solved_idx >= 0) ? solved_idx : best_idx;
    std::string actions = reconstruct(nodes, target_idx);
    int moves = 0, pushes = 0, on_goal = 0, fplayer = 0;
    std::vector<int> fboxes;
    std::string canonical, err;
    bool solved = false;
    if (!verify_replay(b, actions, moves, pushes, on_goal, fplayer, fboxes, canonical, solved, err)) {
        std::cerr << "INTERNAL ERROR: " << err << "\n";
        std::exit(3);
    }

    std::cout << "{"
              << "\"solved\":" << (solved ? "true" : "false") << ","
              << "\"moves\":" << moves << ","
              << "\"pushes\":" << pushes << ","
              << "\"boxes_on_goal\":" << on_goal << ","
              << "\"total_boxes\":" << b.goal_count << ","
              << "\"expanded_nodes\":" << expanded << ","
              << "\"solve_ms\":" << ms << ","
              << "\"actions\":\"" << canonical << "\""
              << "}\n";
}

int main(int argc, char** argv) {
    std::string mode = "baseline_bfs";
    int node_limit = 20000;
    std::string replay_actions;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--mode" && i + 1 < argc) mode = argv[++i];
        else if (a == "--node-limit" && i + 1 < argc) node_limit = std::stoi(argv[++i]);
        else if (a == "--actions" && i + 1 < argc) replay_actions = argv[++i];
    }

    Board b;
    if (!parse_board(std::cin, b)) {
        std::cerr << "failed to parse board\n";
        return 2;
    }

    if (mode == "baseline_bfs") {
        run_baseline_bfs(b, node_limit);
    } else if (mode == "replay") {
        int moves = 0, pushes = 0, on_goal = 0, fplayer = 0;
        std::vector<int> fboxes;
        std::string canonical, err;
        bool solved = false;
        if (!verify_replay(b, replay_actions, moves, pushes, on_goal, fplayer, fboxes, canonical, solved, err)) {
            std::cerr << "replay invalid: " << err << "\n";
            return 4;
        }
        std::cout << "{"
                  << "\"valid\":true,"
                  << "\"solved\":" << (solved ? "true" : "false") << ","
                  << "\"moves\":" << moves << ","
                  << "\"pushes\":" << pushes << ","
                  << "\"boxes_on_goal\":" << on_goal << ","
                  << "\"total_boxes\":" << b.goal_count << ","
                  << "\"final_player\":" << fplayer << ","
                  << "\"final_boxes\":[";
        for (size_t i = 0; i < fboxes.size(); ++i) {
            if (i) std::cout << ",";
            std::cout << fboxes[i];
        }
        std::cout << "],\"actions\":\"" << canonical << "\"}\n";
    } else {
        std::cerr << "unknown mode: " << mode << "\n";
        return 2;
    }
    return 0;
}
