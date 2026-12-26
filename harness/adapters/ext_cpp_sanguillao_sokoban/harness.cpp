// Deterministic CLI harness for SanGuillao/SokobanSolver (commit 0647de30be7d)
// Compiles unmodified upstream Sokoban.cpp, Moving.cpp, BFS.cpp, DFS.cpp, Astar.cpp.
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <limits>
#include <queue>
#include <sstream>
#include <stack>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

#define private public
#include "Sokoban.h"
#undef private

namespace {

std::vector<std::string> read_map_lines(const std::string& path) {
    std::ifstream in(path.c_str());
    if (!in) {
        std::cerr << "ERROR: cannot open map file: " << path << "\n";
        std::exit(2);
    }
    std::vector<std::string> lines;
    std::string line;
    while (std::getline(in, line)) {
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        if (!line.empty()) {
            lines.push_back(line);
        }
    }
    if (lines.empty()) {
        std::cerr << "ERROR: empty map file: " << path << "\n";
        std::exit(2);
    }
    size_t width = lines[0].size();
    for (size_t i = 0; i < lines.size(); ++i) {
        if (lines[i].size() != width) {
            std::cerr << "ERROR: non-rectangular map row " << i << "\n";
            std::exit(2);
        }
    }
    return lines;
}

void init_upstream(Sokoban& sok, Sokoban::Stage& st, const std::vector<std::string>& lines) {
    int rows = static_cast<int>(lines.size());
    int cols = static_cast<int>(lines[0].size());
    // Clean previous Stage matrix allocated by Stage()
    for (int i = 0; i < st.row; ++i) {
        delete[] st.matrix[i];
    }
    delete[] st.matrix;

    st.row = rows;
    st.col = cols;
    st.g = 0;
    st.h = 0;
    st.f = 0;
    st.isDead = false;
    st.matrix = new char*[rows];

    sok.listOfStorageLoc.clear();
    sok.listOfBoxesLoc.clear();

    for (int r = 0; r < rows; ++r) {
        st.matrix[r] = new char[cols];
        for (int c = 0; c < cols; ++c) {
            char ch = lines[r][c];
            st.matrix[r][c] = ch;
            if (ch == 'S') {
                sok.listOfStorageLoc.push_back(Sokoban::StorageLoc(r, c));
            } else if (ch == 'B') {
                sok.listOfBoxesLoc.push_back(Sokoban::BoxLoc(r, c));
            } else if (ch == 'R') {
                sok.locationOfRobot = Sokoban::RobotLoc(r, c);
            }
        }
    }
}

std::string serialize_stage(const Sokoban::Stage& st) {
    std::string key;
    key.reserve(static_cast<size_t>(st.row * st.col));
    for (int r = 0; r < st.row; ++r) {
        for (int c = 0; c < st.col; ++c) {
            key.push_back(st.matrix[r][c]);
        }
    }
    return key;
}

void load_stage_from_key(Sokoban::Stage& st, const std::string& key) {
    int idx = 0;
    for (int r = 0; r < st.row; ++r) {
        for (int c = 0; c < st.col; ++c) {
            st.matrix[r][c] = key[idx++];
        }
    }
    st.isDead = false;
}

// Returns true if move succeeded via upstream Sokoban::Move*, outputs action char (u/d/l/r or U/D/L/R)
// NOTE: We check push vs walk before calling upstream Move*.
bool apply_upstream_move(Sokoban& sok, Sokoban::Stage& src, int dir, std::string& out_key, char& out_ch, bool& was_push) {
    sok.GetRobot(src);
    int rr = sok.locationOfRobot.row;
    int rc = sok.locationOfRobot.col;
    int dr = 0, dc = 0;
    char walk_ch = ' ', push_ch = ' ';
    if (dir == 0) { dr = 0; dc = 1; walk_ch = 'r'; push_ch = 'R'; }
    else if (dir == 1) { dr = -1; dc = 0; walk_ch = 'u'; push_ch = 'U'; }
    else if (dir == 2) { dr = 0; dc = -1; walk_ch = 'l'; push_ch = 'L'; }
    else { dr = 1; dc = 0; walk_ch = 'd'; push_ch = 'D'; }

    if (rr + dr < 0 || rr + dr >= src.row || rc + dc < 0 || rc + dc >= src.col) {
        return false;
    }
    bool next_is_box = (src.matrix[rr + dr][rc + dc] == 'B');

    Sokoban::Stage nxt(src.row, src.col);
    if (dir == 0) {
        Sokoban::Stage tmp = sok.MoveRight(src);
        sok.CopyStages(nxt, tmp);
    } else if (dir == 1) {
        Sokoban::Stage tmp = sok.MoveUp(src);
        sok.CopyStages(nxt, tmp);
    } else if (dir == 2) {
        Sokoban::Stage tmp = sok.MoveLeft(src);
        sok.CopyStages(nxt, tmp);
    } else {
        Sokoban::Stage tmp = sok.MoveDown(src);
        sok.CopyStages(nxt, tmp);
    }

    if (nxt.isDead) {
        return false;
    }
    sok.PutSBack(nxt);
    out_key = serialize_stage(nxt);
    was_push = next_is_box;
    out_ch = was_push ? push_ch : walk_ch;
    return true;
}

// Fast deadlock check for A* pruning: any box NOT on storage in a wall corner
bool has_corner_deadlock(const Sokoban::Stage& st, const std::vector<std::vector<bool>>& is_storage) {
    for (int r = 1; r < st.row - 1; ++r) {
        for (int c = 1; c < st.col - 1; ++c) {
            if (st.matrix[r][c] == 'B' && !is_storage[r][c]) {
                bool up = (st.matrix[r - 1][c] == 'O');
                bool dn = (st.matrix[r + 1][c] == 'O');
                bool lf = (st.matrix[r][c - 1] == 'O');
                bool rt = (st.matrix[r][c + 1] == 'O');
                if ((up || dn) && (lf || rt)) {
                    return true;
                }
            }
        }
    }
    return false;
}

// Admissible heuristic: sum over boxes of min Manhattan distance to any storage (relaxed matching).
int admissible_h(const Sokoban::Stage& st, const std::vector<std::pair<int, int>>& storages) {
    int h = 0;
    for (int r = 0; r < st.row; ++r) {
        for (int c = 0; c < st.col; ++c) {
            if (st.matrix[r][c] == 'B') {
                int best = 1000000;
                for (size_t i = 0; i < storages.size(); ++i) {
                    int d = std::abs(r - storages[i].first) + std::abs(c - storages[i].second);
                    if (d < best) best = d;
                }
                h += best;
            }
        }
    }
    return h;
}

// Check if upstream CheckIfEnd passes for serialized key
bool is_goal_key(Sokoban& sok, Sokoban::Stage& scratch, const std::string& key) {
    load_stage_from_key(scratch, key);
    return sok.CheckIfEnd(scratch);
}

std::string render_board_json(int rows, int cols, const std::string& key) {
    std::ostringstream oss;
    oss << "[";
    for (int r = 0; r < rows; ++r) {
        if (r > 0) oss << ",";
        oss << "\"";
        for (int c = 0; c < cols; ++c) {
            char ch = key[r * cols + c];
            if (ch == '\\' || ch == '"') oss << '\\';
            oss << ch;
        }
        oss << "\"";
    }
    oss << "]";
    return oss.str();
}

std::string render_actions_json(const std::string& acts) {
    std::ostringstream oss;
    oss << "[";
    for (size_t i = 0; i < acts.size(); ++i) {
        if (i > 0) oss << ",";
        oss << "\"" << acts[i] << "\"";
    }
    oss << "]";
    return oss.str();
}

// Baseline: bounded DFS matching upstream DFS.cpp push order (Right, Up, Left, Down -> LIFO pops Down, Left, Up, Right)
void run_solve_baseline(const std::string& map_path, int max_expansions, int max_depth) {
    std::vector<std::string> lines = read_map_lines(map_path);
    Sokoban sok;
    Sokoban::Stage st;
    init_upstream(sok, st, lines);
    int rows = st.row, cols = st.col;

    std::string start_key = serialize_stage(st);
    Sokoban::Stage scratch(rows, cols);

    struct Node {
        std::string key;
        int parent;
        char act;
        int depth;
        int pushes;
    };

    std::vector<Node> nodes;
    nodes.push_back(Node{start_key, -1, '\0', 0, 0});
    std::unordered_set<std::string> visited;
    visited.insert(start_key);

    std::vector<int> stack_ids;
    stack_ids.push_back(0);

    int expansions = 0;
    int solved_id = -1;
    int deepest_id = 0;

    while (!stack_ids.empty() && expansions < max_expansions) {
        int cur_id = stack_ids.back();
        stack_ids.pop_back();
        ++expansions;

        if (nodes[cur_id].depth > nodes[deepest_id].depth) {
            deepest_id = cur_id;
        }

        if (is_goal_key(sok, scratch, nodes[cur_id].key)) {
            solved_id = cur_id;
            break;
        }

        if (nodes[cur_id].depth >= max_depth) {
            continue;
        }

        load_stage_from_key(scratch, nodes[cur_id].key);
        // Push in upstream DFS.cpp order: Right(0), Up(1), Left(2), Down(3)
        for (int dir = 0; dir < 4; ++dir) {
            std::string nxt_key;
            char ch = ' ';
            bool was_push = false;
            if (!apply_upstream_move(sok, scratch, dir, nxt_key, ch, was_push)) {
                continue;
            }
            if (visited.find(nxt_key) != visited.end()) {
                continue;
            }
            visited.insert(nxt_key);
            int nid = static_cast<int>(nodes.size());
            nodes.push_back(Node{nxt_key, cur_id, ch, nodes[cur_id].depth + 1, nodes[cur_id].pushes + (was_push ? 1 : 0)});
            stack_ids.push_back(nid);
        }
    }

    int target_id = (solved_id >= 0) ? solved_id : deepest_id;
    std::string acts;
    int cur = target_id;
    while (nodes[cur].parent >= 0) {
        acts.push_back(nodes[cur].act);
        cur = nodes[cur].parent;
    }
    std::reverse(acts.begin(), acts.end());

    // Final state check
    bool solved = (solved_id >= 0);
    int pushes = nodes[target_id].pushes;
    std::cout << "{"
              << "\"solved\":" << (solved ? "true" : "false") << ","
              << "\"moves\":" << acts.size() << ","
              << "\"pushes\":" << pushes << ","
              << "\"expansions\":" << expansions << ","
              << "\"max_depth\":" << max_depth << ","
              << "\"max_expansions\":" << max_expansions << ","
              << "\"actions\":" << render_actions_json(acts) << ","
              << "\"final_board\":" << render_board_json(rows, cols, nodes[target_id].key)
              << "}\n";
}

// TAS Optimal: admissible move-optimal A* (tie-broken on pushes) using upstream Move*/PutSBack/CheckIfEnd
void run_solve_tas(const std::string& map_path, int max_expansions) {
    std::vector<std::string> lines = read_map_lines(map_path);
    Sokoban sok;
    Sokoban::Stage st;
    init_upstream(sok, st, lines);
    int rows = st.row, cols = st.col;

    std::vector<std::vector<bool>> is_storage(rows, std::vector<bool>(cols, false));
    std::vector<std::pair<int, int>> storages;
    for (std::list<Sokoban::StorageLoc>::iterator it = sok.listOfStorageLoc.begin();
         it != sok.listOfStorageLoc.end(); ++it) {
        is_storage[it->row][it->col] = true;
        storages.push_back(std::make_pair(it->row, it->col));
    }

    std::string start_key = serialize_stage(st);
    Sokoban::Stage scratch(rows, cols);

    struct Node {
        std::string key;
        int parent;
        char act;
        int g;
        int pushes;
    };

    struct HeapItem {
        int f;
        int g;
        int pushes;
        int id;
        bool operator>(const HeapItem& o) const {
            if (f != o.f) return f > o.f;
            if (pushes != o.pushes) return pushes > o.pushes;
            if (g != o.g) return g < o.g;
            return id > o.id;
        }
    };

    std::vector<Node> nodes;
    nodes.push_back(Node{start_key, -1, '\0', 0, 0});
    std::unordered_map<std::string, int> best_g;
    best_g[start_key] = 0;

    std::priority_queue<HeapItem, std::vector<HeapItem>, std::greater<HeapItem>> pq;
    int h0 = admissible_h(st, storages);
    pq.push(HeapItem{h0, 0, 0, 0});

    int expansions = 0;
    int solved_id = -1;
    int best_id = 0;
    int best_h = h0;

    while (!pq.empty() && expansions < max_expansions) {
        HeapItem top = pq.top();
        pq.pop();

        const Node cur_node = nodes[top.id];
        std::unordered_map<std::string, int>::iterator git = best_g.find(cur_node.key);
        if (git != best_g.end() && cur_node.g > git->second) {
            continue;
        }

        ++expansions;
        load_stage_from_key(scratch, cur_node.key);

        if (sok.CheckIfEnd(scratch)) {
            solved_id = top.id;
            break;
        }

        int cur_h = top.f - top.g;
        if (cur_h < best_h || (cur_h == best_h && cur_node.g < nodes[best_id].g)) {
            best_h = cur_h;
            best_id = top.id;
        }

        for (int dir = 0; dir < 4; ++dir) {
            std::string nxt_key;
            char ch = ' ';
            bool was_push = false;
            if (!apply_upstream_move(sok, scratch, dir, nxt_key, ch, was_push)) {
                continue;
            }
            int ng = cur_node.g + 1;
            std::unordered_map<std::string, int>::iterator nit = best_g.find(nxt_key);
            if (nit != best_g.end() && ng >= nit->second) {
                continue;
            }
            Sokoban::Stage nstage(rows, cols);
            load_stage_from_key(nstage, nxt_key);
            if (has_corner_deadlock(nstage, is_storage)) {
                continue;
            }
            int nh = admissible_h(nstage, storages);
            best_g[nxt_key] = ng;
            int nid = static_cast<int>(nodes.size());
            nodes.push_back(Node{nxt_key, top.id, ch, ng, cur_node.pushes + (was_push ? 1 : 0)});
            pq.push(HeapItem{ng + nh, ng, cur_node.pushes + (was_push ? 1 : 0), nid});
        }
    }

    int target_id = (solved_id >= 0) ? solved_id : best_id;
    std::string acts;
    int cur = target_id;
    while (nodes[cur].parent >= 0) {
        acts.push_back(nodes[cur].act);
        cur = nodes[cur].parent;
    }
    std::reverse(acts.begin(), acts.end());

    bool solved = (solved_id >= 0);
    int pushes = nodes[target_id].pushes;
    std::cout << "{"
              << "\"solved\":" << (solved ? "true" : "false") << ","
              << "\"moves\":" << acts.size() << ","
              << "\"pushes\":" << pushes << ","
              << "\"expansions\":" << expansions << ","
              << "\"max_expansions\":" << max_expansions << ","
              << "\"actions\":" << render_actions_json(acts) << ","
              << "\"final_board\":" << render_board_json(rows, cols, nodes[target_id].key)
              << "}\n";
}

// Replay an action sequence strictly through upstream Sokoban::Move*/PutSBack/CheckIfEnd
void run_verify(const std::string& map_path, const std::string& actions) {
    std::vector<std::string> lines = read_map_lines(map_path);
    Sokoban sok;
    Sokoban::Stage st;
    init_upstream(sok, st, lines);
    int rows = st.row, cols = st.col;

    int pushes = 0;
    for (size_t i = 0; i < actions.size(); ++i) {
        char c = actions[i];
        int dir = -1;
        bool expect_push = false;
        if (c == 'r' || c == 'R') { dir = 0; expect_push = (c == 'R'); }
        else if (c == 'u' || c == 'U') { dir = 1; expect_push = (c == 'U'); }
        else if (c == 'l' || c == 'L') { dir = 2; expect_push = (c == 'L'); }
        else if (c == 'd' || c == 'D') { dir = 3; expect_push = (c == 'D'); }
        else {
            std::cerr << "ERROR: invalid action char '" << c << "' at index " << i << "\n";
            std::exit(3);
        }

        std::string nxt_key;
        char actual_ch = ' ';
        bool was_push = false;
        if (!apply_upstream_move(sok, st, dir, nxt_key, actual_ch, was_push)) {
            std::cerr << "ERROR: illegal/dead move '" << c << "' at index " << i << "\n";
            std::exit(4);
        }
        if (was_push != expect_push) {
            std::cerr << "ERROR: push mismatch at index " << i << " expected " << expect_push << " got " << was_push << "\n";
            std::exit(5);
        }
        if (was_push) ++pushes;
        load_stage_from_key(st, nxt_key);
    }

    bool solved = sok.CheckIfEnd(st);
    std::string final_key = serialize_stage(st);
    std::cout << "{"
              << "\"solved\":" << (solved ? "true" : "false") << ","
              << "\"moves\":" << actions.size() << ","
              << "\"pushes\":" << pushes << ","
              << "\"final_board\":" << render_board_json(rows, cols, final_key)
              << "}\n";
}

}  // namespace

int main(int argc, char** argv) {
    std::string cmd, map_path, actions;
    int max_expansions = 250000;
    int max_depth = 80;

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        if (a == "--cmd" && i + 1 < argc) cmd = argv[++i];
        else if (a == "--map" && i + 1 < argc) map_path = argv[++i];
        else if (a == "--actions" && i + 1 < argc) actions = argv[++i];
        else if (a == "--max-expansions" && i + 1 < argc) max_expansions = std::atoi(argv[++i]);
        else if (a == "--max-depth" && i + 1 < argc) max_depth = std::atoi(argv[++i]);
    }

    if (cmd.empty() || map_path.empty()) {
        std::cerr << "Usage: harness --cmd <solve-baseline|solve-tas|verify> --map <path> [--actions <str>] [--max-expansions N] [--max-depth D]\n";
        return 1;
    }

    if (cmd == "solve-baseline") {
        run_solve_baseline(map_path, max_expansions, max_depth);
    } else if (cmd == "solve-tas") {
        run_solve_tas(map_path, max_expansions);
    } else if (cmd == "verify") {
        run_verify(map_path, actions);
    } else {
        std::cerr << "ERROR: unknown cmd: " << cmd << "\n";
        return 1;
    }
    return 0;
}
